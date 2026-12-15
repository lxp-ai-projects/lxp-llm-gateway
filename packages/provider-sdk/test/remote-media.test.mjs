import assert from 'node:assert/strict';
import test from 'node:test';
import { Agent } from 'undici';
import { isStoredProviderDestinationAllowed } from '../dist/index.js';
import {
  fetchPublicImageReferenceAsDataUrl as download,
  fetchPublicHttpsMedia,
  RetryablePreSubmissionError,
  pinnedLookup,
  validatePublicHttpsImageUrl,
} from '../dist/image-reference-utils.js';

const publicAnswer = [{ address: '93.184.216.34', family: 4 }];
const policy = {
  lookupHostname: async () => publicAnswer,
  allowedMimeTypes: new Set(['image/png']),
  maxBytes: 4,
  timeoutMs: 1000,
};
const url = 'https://fixture.invalid/input';

test('stored Google access checks every native endpoint header regardless of case', () => {
  const access = { baseUrl: 'https://generativelanguage.googleapis.com',
    headers: { 'X-Google-Native-Base-Url': 'https://unapproved.invalid' } };
  assert.equal(isStoredProviderDestinationAllowed('google', access), false);
});

test('DNS cancellation and timeout precede any network request', async () => {
  const stalled = { ...policy, timeoutMs: 10, lookupHostname: () => new Promise(() => {}),
    fetchWithTimeout: () => assert.fail('unexpected fetch') };
  const controller = new AbortController();
  const pending = fetchPublicHttpsMedia(url, { redirect: 'error', signal: controller.signal }, stalled);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  const keepAlive = setTimeout(() => {}, 1000);
  try {
    await assert.rejects(fetchPublicHttpsMedia(url, { redirect: 'error' }, stalled), { name: 'TimeoutError' });
    await assert.rejects(validatePublicHttpsImageUrl(url, stalled), RetryablePreSubmissionError);
  } finally {
    clearTimeout(keepAlive);
  }
});

test('media connections pin the approved addresses, preserving the original HTTPS hostname', async () => {
  const lookup = pinnedLookup('fixture.invalid', publicAnswer);
  lookup('fixture.invalid', { all: true }, (err, addresses) => {
    assert.ifError(err);
    assert.deepEqual(addresses, publicAnswer);
  });
  lookup('foreign.invalid', {}, err => assert.match(err.message, /Unexpected/));
  let lookups = 0;
  const result = await download(url, {
    ...policy,
    lookupHostname: async () => ++lookups === 1 ? publicAnswer : [{ address: '127.0.0.1', family: 4 }],
    fetchWithTimeout: async (target, init) => {
      assert.equal(target, url);
      assert.ok(init.dispatcher instanceof Agent);
      assert.equal(init.redirect, 'manual');
      return new Response('test', { headers: { 'content-type': 'image/png' } });
    },
  });
  assert.equal(lookups, 1);
  assert.equal(result.url, 'data:image/png;base64,dGVzdA==');
});

test('deny non-public literal, mixed DNS and rebound redirect destinations', async () => {
  for (const host of ['127.1', '100.64.0.1', '169.254.169.254', '168.63.129.16',
    '[::ffff:127.0.0.1]', '[fe90::1]', '[64:ff9b::1]', '[fc00::1]', 'localhost', 'fixture.invalid:444']) {
    await assert.rejects(validatePublicHttpsImageUrl('https://' + host, policy));
  }
  let requests = 0;
  await assert.rejects(download(url, {
    ...policy,
    lookupHostname: async () => requests ? [...publicAnswer, { address: '10.0.0.1', family: 4 }] : publicAnswer,
    fetchWithTimeout: async () => {
      requests++;
      return new Response(null, { status: 302, headers: { location: '/second' } });
    },
  }), /private/);
  assert.equal(requests, 1);
});

test('bounded reads cancel oversized streams and discard upstream error bodies', async () => {
  let cancelled = false;
  await assert.rejects(download(url, { ...policy, fetchWithTimeout: async () =>
    new Response(new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(3)); },
      cancel() { cancelled = true; },
    }), { headers: { 'content-type': 'image/png' } }),
  }), /size limit/);
  assert.ok(cancelled);
  await assert.rejects(download(url, { ...policy, fetchWithTimeout: async () =>
    new Response('private content', { status: 403 }),
  }), { message: 'Remote image fetch failed with status 403.' });
});
