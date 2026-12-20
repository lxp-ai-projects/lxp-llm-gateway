import assert from 'node:assert/strict';
import test from 'node:test';

import { RetryablePreSubmissionError } from '@lxp/provider-sdk';
import { XaiProviderAdapter } from './index';
import { XAiVideoApiClient } from './video/api-client.js';

class XaiProviderAdapterTestDouble extends XaiProviderAdapter {
  constructor(
    private readonly resolvedAddresses: Array<{
      address: string;
      family: number;
    }> = [{ address: '93.184.216.34', family: 4 }],
  ) {
    super();
  }

  protected override lookupHostname() {
    return Promise.resolve(this.resolvedAddresses);
  }
}

test('xAI discovers, deduplicates and routes a newly listed chat model', async (t) => {
  const calls = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, init?: RequestInit) => {
      switch (new URL(url).pathname) {
        case '/v1/models':
          return Response.json({
            data: [{ id: 'grok-future' }, { id: 'current' }, { id: 'unknown' }],
          });
        case '/v1/language-models':
          return Response.json({
            models: [
              { id: 'grok-future', version: '42', aliases: ['current'] },
            ],
          });
        case '/v1/image-generation-models':
          return Response.json({ models: [{ id: 'grok-imagine-image' }] });
        case '/v1/video-generation-models':
          return Response.json({
            models: [
              { id: 'grok-imagine-video-1.5' },
              { id: 'grok-imagine-video-1.5-lite' },
            ],
          });
        case '/v1/chat/completions':
          assert.equal(JSON.parse(String(init?.body)).model, 'grok-future');
          return Response.json({
            choices: [{ message: { content: 'hello' } }],
          });
        default:
          throw new Error('Unexpected endpoint');
      }
    },
  );
  const adapter = new XaiProviderAdapterTestDouble();
  const context = {
    requestId: 'discovery',
    userId: 'user',
    tenantId: 'tenant',
    providerAccess: { apiKey: 'mock' },
  };
  const [models, same] = await Promise.all([
    adapter.listModels(context),
    adapter.listModels(context),
  ]);
  assert.deepEqual(models, same);
  assert.equal(calls.mock.callCount(), 4);
  assert.deepEqual(
    models.map((model) => model.id),
    [
      'grok-future',
      'unknown',
      'grok-imagine-image',
      'grok-imagine-video-1.5',
      'grok-imagine-video-1.5-lite',
    ],
  );
  assert.equal(models[0]?.discovery?.version, '42');
  assert.deepEqual(models[0]?.discovery?.aliases, ['current']);
  assert.equal(models[1]?.capabilities, undefined);
  const image = await adapter.listImageCatalog(context);
  assert.equal(image.defaultModelId, 'grok-imagine-image');
  assert.equal(image.models.length, 1);
  const video = await adapter.listVideoCatalog(context);
  assert.equal(
    video.models[0]?.capabilities.supportedVideoResolutions?.[2]?.label,
    '1080p (native)',
  );
  assert.equal(
    video.models[1]?.capabilities.supportedVideoResolutions?.[2]?.label,
    '1080p (upscaled)',
  );
  const result = await adapter.chat(
    { model: models[0]?.id, messages: [{ role: 'user', content: 'hello' }] },
    context,
  );
  assert.equal(result.message.content, 'hello');
});

test('xAI refresh preserves stale snapshots on partial failure and evicts them on denial', async (t) => {
  let state = 'initial';
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const category = new URL(url).pathname.split('/').at(-1);
    if (category === 'models') return Response.json({ data: [] });
    if (category === 'language-models' && state === 'partial')
      return new Response(null, { status: 503 });
    if (category === 'video-generation-models' && state === 'denied')
      return new Response(null, { status: 403 });
    return Response.json({
      models:
        category === 'language-models' && state === 'initial'
          ? [{ id: 'model-a' }]
          : [],
    });
  });
  const adapter = new XaiProviderAdapterTestDouble();
  const context = {
    requestId: 'discovery',
    userId: 'user',
    tenantId: 'tenant-a',
    providerAccess: { apiKey: 'mock' },
  };
  const refresh = { ...context, metadata: { refreshDiscovery: true } };
  assert.equal((await adapter.listModels(context)).length, 1);
  state = 'partial';
  const stale = await adapter.listModels(refresh);
  assert.equal(stale[0]?.discovery?.stale, true);
  assert.equal(stale[0]?.discovery?.availability, 'unknown');
  await assert.rejects(
    adapter.listModels({ ...context, tenantId: 'tenant-b' }),
    /503/,
  );
  await assert.rejects(
    adapter.listModels({ ...context, providerAccess: { apiKey: 'rotated' } }),
    /503/,
  );
  state = 'removed';
  assert.deepEqual(await adapter.listModels(refresh), []);
  assert.equal((await adapter.listImageCatalog(context)).defaultModelId, null);
  state = 'initial';
  await adapter.listModels(refresh);
  state = 'denied';
  await assert.rejects(adapter.listModels(refresh), /403/);
  state = 'partial';
  await assert.rejects(adapter.listModels(context), /503/);
  assert.equal(fetchMock.mock.callCount(), 32);
});

test('XaiProviderAdapter sends chat requests to the xAI chat completions endpoint', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: 'hello from grok',
            },
          },
        ],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 12,
          total_tokens: 22,
        },
      }),
      {
        status: 200,
        headers: {
          'content-type': 'application/json',
        },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new XaiProviderAdapterTestDouble();
    const response = await adapter.chat(
      {
        model: 'grok-4-fast',
        messages: [{ role: 'user', content: 'hello' }],
      },
      {
        requestId: 'request-1',
        userId: 'user-1',
        providerAccess: {
          apiKey: 'xai-token',
        },
      },
    );

    assert.equal(calls[0]?.url, 'https://api.x.ai/v1/chat/completions');
    assert.equal(response.providerId, 'xai');
    assert.equal(response.model, 'grok-4-fast');
    assert.equal(response.message.content, 'hello from grok');
    assert.equal(response.usage?.totalTokens, 22);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XaiProviderAdapter forwards multimodal chat content blocks unchanged', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(
      JSON.stringify({
        choices: [
          {
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: 'hello from grok',
            },
          },
        ],
      }),
      {
        status: 200,
        headers: {
          'content-type': 'application/json',
        },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new XaiProviderAdapterTestDouble();
    await adapter.chat(
      {
        model: 'grok-4-fast',
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'What is in this image?',
              },
              {
                type: 'image_url',
                image_url: {
                  url: 'https://example.com/reference.png',
                },
              },
            ],
          },
        ],
      },
      {
        requestId: 'request-multimodal-1',
        userId: 'user-1',
        providerAccess: {
          apiKey: 'xai-token',
        },
      },
    );

    const body = JSON.parse(String(calls[0]?.init?.body ?? '{}')) as {
      messages?: unknown;
    };
    assert.deepEqual(body.messages, [
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: 'What is in this image?',
          },
          {
            type: 'image_url',
            image_url: {
              url: 'https://example.com/reference.png',
            },
          },
        ],
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XaiProviderAdapter sends image generation requests to the xAI images endpoint', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(
      JSON.stringify({
        created: 123,
        model: 'grok-imagine-image',
        data: [
          {
            url: 'https://cdn.x.ai/generated-1.jpg',
            revised_prompt: 'expanded prompt',
          },
        ],
      }),
      {
        status: 200,
        headers: {
          'content-type': 'application/json',
        },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new XaiProviderAdapterTestDouble();
    const response = await adapter.generateImage?.(
      {
        model: 'grok-imagine-image',
        prompt: 'A studio portrait of a fox astronaut',
        n: 1,
        aspectRatio: '1:1',
        responseFormat: 'url',
        resolution: '2k',
      },
      {
        requestId: 'request-1',
        userId: 'user-1',
        providerAccess: {
          apiKey: 'xai-token',
        },
      },
    );

    assert.equal(calls[0]?.url, 'https://api.x.ai/v1/images/generations');
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      model: 'grok-imagine-image',
      prompt: 'A studio portrait of a fox astronaut',
      n: 1,
      aspect_ratio: '1:1',
      response_format: 'url',
      resolution: '2k',
    });
    assert.equal(response?.images[0]?.url, 'https://cdn.x.ai/generated-1.jpg');
    assert.equal(response?.images[0]?.revisedPrompt, 'expanded prompt');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XaiProviderAdapter submits image-to-video requests to the xAI videos endpoint', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(
      JSON.stringify({
        request_id: 'video-request-123',
      }),
      {
        status: 200,
        headers: {
          'content-type': 'application/json',
        },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new XaiProviderAdapterTestDouble();
    const response = await adapter.submitVideoGeneration?.(
      {
        model: 'grok-imagine-video',
        prompt: 'Animate the portrait with subtle motion',
        durationSeconds: 5,
        resolution: '480p',
        referenceImages: [
          {
            type: 'image_url',
            url: 'https://example.com/reference.png',
          },
        ],
      },
      {
        requestId: 'request-video-submit',
        userId: 'user-1',
        providerAccess: {
          apiKey: 'xai-token',
        },
      },
    );

    assert.equal(calls[0]?.url, 'https://api.x.ai/v1/videos/generations');
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      model: 'grok-imagine-video',
      prompt: 'Animate the portrait with subtle motion',
      image: {
        url: 'https://example.com/reference.png',
      },
      duration: 5,
      resolution: '480p',
    });
    assert.equal(response?.status, 'queued');
    assert.equal(response?.id, 'video-request-123');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XaiProviderAdapter polls completed video jobs and downloads the provider artifact', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const rawUrl = String(url);
    calls.push({ url: rawUrl, init });

    if (rawUrl === 'https://api.x.ai/v1/videos/video-request-123') {
      return new Response(
        JSON.stringify({
          request_id: 'video-request-123',
          status: 'done',
          model: 'grok-imagine-video',
          video: {
            url: 'https://videos.x.ai/output.mp4',
            duration: 9,
          },
        }),
        {
          status: 200,
          headers: {
            'content-type': 'application/json',
          },
        },
      );
    }

    return new Response(new TextEncoder().encode('video-bytes'), {
      status: 200,
      headers: {
        'content-type': 'video/mp4',
      },
    });
  }) as typeof fetch;

  try {
    const adapter = new XaiProviderAdapterTestDouble();
    const job = await adapter.getVideoGenerationJob?.('video-request-123', {
      requestId: 'request-video-status',
      userId: 'user-1',
      providerAccess: {
        apiKey: 'xai-token',
      },
      metadata: {
        requestedModel: 'grok-imagine-video',
        prompt: 'Animate the portrait with subtle motion',
      },
    });

    assert.equal(job?.status, 'succeeded');
    assert.equal(job?.outputs[0]?.contentUrl, 'https://videos.x.ai/output.mp4');

    const stream = await adapter.downloadVideoOutput?.('video-request-123', 0, {
      requestId: 'request-video-download',
      userId: 'user-1',
      providerAccess: {
        apiKey: 'xai-token',
      },
      metadata: {
        requestedModel: 'grok-imagine-video',
      },
    });
    const reader = stream?.getReader();
    const firstChunk = await reader?.read();

    assert.match(new TextDecoder().decode(firstChunk?.value), /video-bytes/);
    assert.ok(
      calls.some(
        (call) => call.url === 'https://api.x.ai/v1/videos/video-request-123',
      ),
    );
    assert.ok(
      calls.some((call) => call.url === 'https://videos.x.ai/output.mp4'),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XAiVideoApiClient downloads only trusted x.ai video artifacts without forwarding auth headers', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(new TextEncoder().encode('video-bytes'), {
      status: 200,
      headers: {
        'content-type': 'video/mp4',
      },
    });
  }) as typeof fetch;

  try {
    const client = new XAiVideoApiClient(
      'https://api.x.ai/v1',
      90_000,
      async () => [{ address: '93.184.216.34', family: 4 }],
    );

    const response = await client.downloadVideoContent(
      {
        requestId: 'request-video-download',
        userId: 'user-1',
        providerAccess: {
          apiKey: 'xai-token',
          headers: {
            authorization: 'Bearer custom-token',
          },
        },
      },
      'https://videos.x.ai/output.mp4',
    );
    const reader = response.body?.getReader();
    const firstChunk = await reader?.read();

    assert.match(new TextDecoder().decode(firstChunk?.value), /video-bytes/);
    assert.equal(calls[0]?.url, 'https://videos.x.ai/output.mp4');
    assert.equal(calls[0]?.init?.headers, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XAiVideoApiClient rejects non-x.ai video artifact URLs before downloading', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(new TextEncoder().encode('video-bytes'), {
      status: 200,
      headers: {
        'content-type': 'video/mp4',
      },
    });
  }) as typeof fetch;

  try {
    const client = new XAiVideoApiClient(
      'https://api.x.ai/v1',
      90_000,
      async () => [{ address: '93.184.216.34', family: 4 }],
    );

    await assert.rejects(
      () =>
        client.downloadVideoContent(
          {
            requestId: 'request-video-download',
            userId: 'user-1',
            providerAccess: {
              apiKey: 'xai-token',
            },
          },
          'https://example.com/output.mp4',
        ),
      /xAI video download URLs must be owned by x\.ai or a trusted x\.ai subdomain\./,
    );

    assert.equal(calls.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XaiProviderAdapter sends image edit requests with reference images to the xAI edits endpoint', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(
      JSON.stringify({
        model: 'grok-imagine-image',
        data: [
          {
            b64_json: 'base64-image',
          },
        ],
      }),
      {
        status: 200,
        headers: {
          'content-type': 'application/json',
        },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new XaiProviderAdapterTestDouble();
    const response = await adapter.editImage?.(
      {
        model: 'grok-imagine-image',
        prompt: 'Turn this into a watercolor illustration',
        images: [
          {
            type: 'image_url',
            url: 'https://example.com/reference.png',
          },
          {
            type: 'data_url',
            url: 'data:image/png;base64,abc123',
          },
        ],
        responseFormat: 'b64_json',
        resolution: '1k',
      },
      {
        requestId: 'request-2',
        userId: 'user-1',
        providerAccess: {
          apiKey: 'xai-token',
        },
      },
    );

    assert.equal(calls[0]?.url, 'https://api.x.ai/v1/images/edits');
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      model: 'grok-imagine-image',
      prompt: 'Turn this into a watercolor illustration',
      response_format: 'b64_json',
      resolution: '1k',
      images: [
        {
          type: 'image_url',
          url: 'https://example.com/reference.png',
        },
        {
          type: 'image_url',
          url: 'data:image/png;base64,abc123',
        },
      ],
    });
    assert.equal(response?.images[0]?.b64Json, 'base64-image');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XaiProviderAdapter formats image client errors generically', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(
      JSON.stringify({
        code: 'Client specified an invalid argument',
        error:
          'This model supports at most 1 input image(s), but 2 were provided.',
      }),
      {
        status: 400,
        headers: {
          'content-type': 'application/json',
        },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new XaiProviderAdapterTestDouble();

    await assert.rejects(
      () =>
        adapter.editImage(
          {
            model: 'grok-imagine-image',
            prompt: 'Turn this into a watercolor illustration',
            images: [
              {
                type: 'image_url',
                url: 'https://example.com/reference.png',
              },
              {
                type: 'image_url',
                url: 'https://example.com/reference-2.png',
              },
            ],
            responseFormat: 'b64_json',
          },
          {
            requestId: 'request-4',
            userId: 'user-1',
            providerAccess: {
              apiKey: 'xai-token',
            },
          },
        ),
      /xAI image edit failed with status 400: Client specified an invalid argument\. This model supports at most 1 input image\(s\), but 2 were provided\./,
    );

    assert.equal(calls[0]?.url, 'https://api.x.ai/v1/images/edits');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('XaiProviderAdapter rejects private or local remote image targets before calling xAI', async () => {
  const adapter = new XaiProviderAdapterTestDouble([
    { address: '127.0.0.1', family: 4 },
  ]);

  await assert.rejects(
    () =>
      adapter.editImage(
        {
          model: 'grok-imagine-image',
          prompt: 'Edit this image',
          images: [
            {
              type: 'image_url',
              url: 'https://example.com/reference.png',
            },
          ],
          responseFormat: 'b64_json',
        },
        {
          requestId: 'request-3',
          userId: 'user-1',
          providerAccess: {
            apiKey: 'xai-token',
          },
        },
      ),
    /cannot resolve to private or local IP ranges/,
  );
});

test('xAI status deadlines include JSON body reads and preserve caller cancellation', async (t) => {
  const adapter = new XaiProviderAdapterTestDouble();
  const context = { requestId: 'test', userId: 'user', providerAccess: {} };
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    assert.equal(init.redirect, 'error');
    return new Response(new ReadableStream({
      start(controller) { controller.error(new DOMException('deadline', 'TimeoutError')); },
    }));
  });
  await assert.rejects(adapter.getVideoGenerationJob('id', context), { upstreamStatus: 504 });
  const signal = AbortSignal.abort(new Error('caller cancelled'));
  await assert.rejects(adapter.getVideoGenerationJob('id', { ...context, signal }), /caller cancelled/);
});

test('xAI ignores malformed discovery snapshots and does not cache invalid modality fields', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url: string) =>
    Response.json(String(url).endsWith('/models') ? { data: [] } :
      { models: [{ id: 'broken', input_modalities: {} }] }));
  const adapter = new XaiProviderAdapterTestDouble();
  await assert.rejects(adapter.listModels({
    requestId: 'request', userId: 'user', providerAccess: { apiKey: 'fixture' },
  }), /Invalid xAI model listing/);
});

test('xAI distinguishes temporary DNS failures from unsafe video inputs before submission', async () => {
  const client = new XAiVideoApiClient('https://api.x.ai/v1', 1000, async () => {
    throw Object.assign(new Error('temporary lookup failure'), { code: 'EAI_AGAIN' });
  });
  await assert.rejects(client.validateVideoInput('https://example.invalid/frame'), RetryablePreSubmissionError);
  await assert.rejects(client.validateVideoInput('https://127.0.0.1/frame'), { upstreamStatus: 400 });
});

test('xAI inline video and image inputs require the correct media type and valid base64', async () => {
  const api = new XAiVideoApiClient('https://api.x.ai/v1', 1000, async () => []);
  await assert.rejects(api.validateVideoInput('data:video/mp4;base64,YQ==', 'image'));
  await assert.rejects(api.validateVideoInput('data:image/png;base64,YQ==', 'video'));
  await assert.rejects(api.validateVideoInput('data:image/png;base64,?!', 'image'));
  await api.validateVideoInput('data:video/mp4;base64,YQ==', 'video');
});
