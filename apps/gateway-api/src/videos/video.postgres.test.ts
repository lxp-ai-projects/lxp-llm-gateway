import 'reflect-metadata';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { DataSource, type EntityManager } from 'typeorm';

import type { GatewayAuthContext } from '../auth/auth.types';
import { GatewayTelemetryService } from '../gateway/gateway-telemetry.service';
import { AuditLogEntity } from '../persistence/entities/audit-log.entity';
import { MediaAssetEntity } from '../persistence/entities/media-asset.entity';
import { MediaGenerationJobEntity } from '../persistence/entities/media-generation-job.entity';
import { UsageEventEntity } from '../persistence/entities/usage-event.entity';
import { TenantRlsService } from '../persistence/tenant-rls.service';
import { MediaStorageService } from './media-storage.service';
import { VideoApplicationService } from './video-application.service';

// No application DB URLs. Only run against an isolated loopback container.
test('PostgreSQL serializes video admission and completion with tenant-scoped durable outputs', async (t) => {
  const password = randomUUID();
  const docker = (...args: string[]) => execFileSync('docker', args, {
    encoding: 'utf8', env: { ...process.env, POSTGRES_PASSWORD: password },
  }).trim();
  const root = await mkdtemp(path.join(tmpdir(), 'lxp-video-'));
  const previous = process.env.GATEWAY_MEDIA_STORAGE_DIR;
  process.env.GATEWAY_MEDIA_STORAGE_DIR = root;
  const connections: DataSource[] = [];
  let id = '';
  t.after(async () => {
    try {
      try {
        for (const db of connections) if (db.isInitialized) await db.destroy();
      } finally {
        if (/^[a-f0-9]{64}$/.test(id)) docker('stop', '-t', '2', id);
      }
    } finally {
      if (previous === undefined) delete process.env.GATEWAY_MEDIA_STORAGE_DIR;
      else process.env.GATEWAY_MEDIA_STORAGE_DIR = previous;
      await rm(root, { recursive: true });
    }
  });
  id = docker('run', '-d', '--rm', '-p', '127.0.0.1::5432',
    '-e', 'POSTGRES_PASSWORD', 'postgres:17.9-alpine');
  assert.match(id, /^[a-f0-9]{64}$/);
  const port = Number(docker('port', id, '5432/tcp').split(':')[1]);
  const connect = async (username: string) => {
    const db = new DataSource({
      type: 'postgres', host: '127.0.0.1', port, username, password,
      database: 'postgres', installExtensions: false,
      entities: [AuditLogEntity, UsageEventEntity, MediaGenerationJobEntity, MediaAssetEntity],
      migrations: [path.join(__dirname, '../persistence/migrations/17130000000{06,07,11,12,13,14,15}-*.ts').replaceAll('\\', '/')],
    });
    connections.push(db);
    return db.initialize();
  };
  for (let i = 0; i < 60; i++) {
    try {
      docker('exec', id, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres');
      break;
    } catch {
      await delay(250);
    }
  }
  const owner = await connect('postgres');
  await owner.query('CREATE TABLE tenant_model_access_rules (); CREATE TABLE tenant_policies ()');
  assert.equal((await owner.runMigrations()).length, 7);
  await owner.query(`CREATE ROLE video_app LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD '${password}';
    GRANT SELECT, INSERT, UPDATE, DELETE ON media_generation_jobs, media_assets, usage_events, audit_logs TO video_app`);
  await owner.destroy();
  const tenant = randomUUID();
  const other = randomUUID();
  const auth: GatewayAuthContext = {
    userId: randomUUID(), userUuid: randomUUID(), activeTenantId: tenant,
    activeTenantSlug: 'testing', emailHash: 'test', identitySource: 'access-token',
    roles: [], globalRoles: [], defaultProviderId: null, defaultModel: null,
    defaultImageProviderId: null, defaultImageModel: null,
  };
  let submits = 0;
  let downloads = 0;
  let polls = 0;
  const bytes = Buffer.from('video fixture');
  const started = Promise.withResolvers<void>();
  const barrier = Promise.withResolvers<void>();
  const provider = {
    videoPollTimeoutMs: 180_000,
    providerId: 'xai', capabilities: { videoGeneration: true },
    submitVideoGeneration: async () => {
      submits++;
      return { id: randomUUID(), status: 'queued', outputs: [], providerMetadata: { submitted: true } };
    },
    getVideoGenerationJob: async () => {
      polls++;
      started.resolve();
      await barrier.promise;
      return { model: 'provider-version', status: 'succeeded',
        outputs: [{ contentUrl: 'https://vidgen.x.ai/movie', durationSeconds: 7 }] };
    },
    downloadVideoOutput: async () => {
      downloads++;
      return new Response(bytes).body;
    },
  };
  const service = (rls: TenantRlsService, telemetry = new GatewayTelemetryService(rls)) => new VideoApplicationService(
    { findOne: async () => ({ id: auth.userId }) } as never, {} as never,
    { findOne: async () => ({ userId: auth.userId }) } as never,
    { getProvider: () => provider, listProviders: () => [provider] } as never,
    { resolveProviderAccessWithSource: async () => ({ providerAccess: {}, credentialScopeUsed: 'user' }) } as never,
    { assertProviderEnabled: async () => {} } as never,
    { assertScope: () => {} } as never,
    { assertVideoModelAllowed: async () => {} } as never,
    { assertVideoRequestAllowed: async () => {} } as never,
    telemetry, rls, new MediaStorageService(),
  );
  const db = await connect('video_app');
  const rls = new TenantRlsService(db);
  const request = { providerId: 'xai' as const, model: 'grok-imagine-video-1.5',
    prompt: 'scene', idempotencyKey: 'same-key' };
  const jobs = await Promise.all(Array.from({ length: 4 }, () =>
    service(rls).submitVideoGeneration(request, auth)));
  assert.equal(new Set(jobs.map(job => job.id)).size, 1);
  assert.equal(submits, 1);
  const jobId = jobs[0]!.id;
  await rls.withTenantContext(tenant, manager =>
    manager.update(MediaGenerationJobEntity, jobId, { nextPollAfter: null, pollAttempts: 119 }));
  await db.destroy();

  const pool = await connect('video_app');
  const restarted = new TenantRlsService(pool);
  const instance = service(restarted);
  const pending = instance.getJob(jobId, auth);
  await started.promise;
  try {
    // Simulate a read 150 seconds into a still-valid 180-second final lookup.
    await restarted.withTenantContext(tenant, async manager => {
      const claim = await manager.findOneByOrFail(MediaGenerationJobEntity, { id: jobId });
      assert.equal(claim.pollAttempts, 120);
      await manager.update(MediaGenerationJobEntity, jobId, {
        nextPollAfter: new Date(claim.nextPollAfter!.getTime() - 150_000),
      });
    });
    assert.equal((await service(restarted).getJob(jobId, auth)).status, 'queued');
    assert.equal(polls, 1);
  } finally {
    barrier.resolve();
  }
  const completed = await pending;
  assert.equal(downloads, 1);
  assert.equal(completed.status, 'succeeded');
  const assetId = completed.outputs[0]!.assetId!;
  assert.equal((await instance.getJob(jobId, auth)).outputs[0]!.assetId, assetId);
  assert.equal((await readdir(path.join(root, tenant))).length, 1);
  assert.deepEqual((await service(restarted).getAssetContent(assetId, auth)).data, bytes);
  assert.equal((await instance.submitVideoGeneration(request, auth)).id, jobId);
  assert.equal(submits, 1);
  await restarted.withTenantContext(tenant, async manager => {
    assert.equal(await manager.count(MediaGenerationJobEntity), 1);
    assert.equal(await manager.count(MediaAssetEntity), 1);
    const ledger = await manager.find(UsageEventEntity);
    assert.equal(ledger.length, 1);
    assert.equal(ledger[0]!.status, 'success');
    assert.equal(ledger[0]!.credentialScopeUsed, 'user');
    assert.equal(ledger[0]!.metadata?.submitted, true);
    assert.equal(await manager.countBy(AuditLogEntity, { requestId: jobs[0]!.requestId, status: 'success' }), 1);
    assert.equal(ledger[0]!.metadata?.generatedDurationSeconds, 7);
    assert.equal(ledger[0]!.metadata?.providerModel, 'provider-version');
  });
  const foreign = { ...auth, activeTenantId: other };
  await assert.rejects(instance.getJob(jobId, foreign), /not found/);
  await assert.rejects(instance.getAssetContent(assetId, foreign), /not found/);
  for (const table of ['media_generation_jobs', 'media_assets', 'usage_events', 'audit_logs']) {
    await restarted.withTenantContext(other, async manager => {
      assert.deepEqual(await manager.query(`SELECT id FROM ${table}`), []);
      assert.deepEqual(await manager.query(`DELETE FROM ${table} RETURNING id`).then(r => r[0]), []);
    });
    await assert.rejects(restarted.withTenantContext(tenant, manager =>
      manager.query(`UPDATE ${table} SET tenant_id = $1`, [other])), /row-level security/);
    assert.deepEqual(await pool.query(`SELECT id FROM ${table}`), []);
  }
  const otherJob = await instance.submitVideoGeneration(request, foreign);
  assert.notEqual(otherJob.id, jobId);
  assert.equal(submits, 2);

  // Interleave a second reader after the ID commits but before submission accounting.
  const interleaved = new class extends TenantRlsService {
    override async withTenantContext<T>(tenantId: string, work: (manager: EntityManager) => Promise<T>) {
      const result = await super.withTenantContext(tenantId, work);
      if (result instanceof MediaGenerationJobEntity && result.providerJobId && result.status === 'queued') {
        await restarted.withTenantContext(tenant, manager =>
          manager.update(MediaGenerationJobEntity, result.id, { nextPollAfter: null }));
        assert.equal((await instance.getJob(result.id, auth)).status, 'succeeded');
      }
      return result;
    }
  }(pool);
  const late = await service(interleaved).submitVideoGeneration(
    { ...request, idempotencyKey: 'completion-first' }, auth,
  );
  assert.equal(polls, 2);
  await restarted.withTenantContext(tenant, async manager => {
    const event = await manager.findOneByOrFail(UsageEventEntity, { requestId: late.requestId });
    assert.equal(event.status, 'success');
    assert.equal(event.credentialScopeUsed, 'user');
    assert.equal(event.metadata?.submitted, true);
    assert.equal(event.metadata?.generatedDurationSeconds, 7);
    assert.equal(event.metadata?.providerModel, 'provider-version');
    assert.equal(event.metadata?.outputCount, 1);
    assert.equal(await manager.countBy(AuditLogEntity, {
      requestId: late.requestId, action: 'video_generation_submit', status: 'success',
    }), 1);
  });

  // An abandoned final claim expires without issuing a 121st call.
  const abandoned = await instance.submitVideoGeneration({ ...request, idempotencyKey: 'expired' }, auth);
  await restarted.withTenantContext(tenant, manager =>
    manager.update(MediaGenerationJobEntity, abandoned.id, { pollAttempts: 120, nextPollAfter: new Date(0) }));
  assert.equal((await instance.getJob(abandoned.id, auth)).status, 'failed');
  assert.equal(polls, 2);

  Object.assign(provider, {
    submitVideoGeneration: async () => ({
      id: randomUUID(), status: 'succeeded', model: 'instant',
      outputs: [{ durationSeconds: 3, contentUrl: 'https://vidgen.x.ai/instant' }],
    }),
  });
  const instant = await instance.submitVideoGeneration({ ...request, idempotencyKey: 'instant' }, auth);
  assert.equal(instant.status, 'succeeded');
  assert.equal(instant.outputs.length, 1);
  assert.equal(polls, 2);
  await restarted.withTenantContext(tenant, async manager => {
    const event = await manager.findOneByOrFail(UsageEventEntity, { requestId: instant.requestId });
    assert.equal(event.metadata?.generatedDurationSeconds, 3);
    assert.equal(event.metadata?.providerModel, 'instant');
  });
  const before = await readdir(path.join(root, tenant));
  const failing = new GatewayTelemetryService(restarted);
  failing.recordVideoCompletion = async () => { throw new Error('rollback fixture'); };
  const rolledBack = await service(restarted, failing).submitVideoGeneration(
    { ...request, idempotencyKey: 'rollback' }, auth,
  );
  assert.equal(rolledBack.status, 'failed');
  assert.deepEqual(await readdir(path.join(root, tenant)), before);
  assert.deepEqual((await instance.getAssetContent(assetId, auth)).data, bytes);
});
