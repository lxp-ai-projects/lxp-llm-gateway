import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';

import { GoogleProviderAdapter } from './index';

class GoogleProviderAdapterTestDouble extends GoogleProviderAdapter {
  constructor(
    private readonly resolvedAddresses: Array<{
      address: string;
      family: number;
    }>,
  ) {
    super();
  }

  protected override lookupHostname() {
    return Promise.resolve(this.resolvedAddresses);
  }
}

test('GoogleProviderAdapter exposes Veo and Omni video models', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      models: [
        'veo-3.1-generate-preview',
        'veo-3.1-fast-generate-preview',
        'veo-3.1-lite-generate-preview',
        'gemini-omni-1.1-flash',
      ].map((id) => ({ name: 'models/' + id })),
    }),
  );
  const adapter = new GoogleProviderAdapter();
  const catalog = await adapter.listVideoCatalog?.({
    requestId: 'video-catalog',
    userId: 'user-1',
    providerAccess: { apiKey: 'google-token' },
  });

  assert.equal(adapter.capabilities.videoGeneration, true);
  assert.deepEqual(
    catalog?.models.map((model) => model.id),
    [
      'veo-3.1-generate-preview',
      'veo-3.1-fast-generate-preview',
      'veo-3.1-lite-generate-preview',
      'gemini-omni-1.1-flash',
    ],
  );
  assert.equal(
    catalog?.models[0]?.capabilities.supportsVideoAudioGeneration,
    false,
  );
});

test('GoogleProviderAdapter submits and polls a Veo operation', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(
      JSON.stringify(
        calls.length === 1
          ? { name: 'operations/veo-1', done: false }
          : {
              name: 'operations/veo-1',
              done: true,
              response: {
                generateVideoResponse: {
                  generatedSamples: [
                    {
                      video: {
                        uri: 'https://generativelanguage.googleapis.com/v1beta/files/output-1:download',
                      },
                    },
                  ],
                },
              },
            },
      ),
      { status: 200 },
    );
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();
    const context = {
      requestId: 'video-1',
      userId: 'user-1',
      providerAccess: { apiKey: 'google-token' },
    };
    const submitted = await adapter.submitVideoGeneration?.(
      {
        model: 'veo-3.1-generate-preview',
        prompt: 'A mountain sunrise',
        durationSeconds: 8,
        resolution: '1080p',
      },
      context,
    );
    const polled = await adapter.getVideoGenerationJob?.(
      'operations/veo-1',
      context,
    );

    assert.equal(submitted?.status, 'running');
    assert.equal(polled?.status, 'succeeded');
    assert.equal(
      calls[0]?.url,
      'https://generativelanguage.googleapis.com/v1beta/models/veo-3.1-generate-preview:predictLongRunning',
    );
    assert.equal(
      calls[1]?.url,
      'https://generativelanguage.googleapis.com/v1beta/operations/veo-1',
    );
    assert.equal(
      (calls[0]?.init?.headers as Record<string, string>)['x-goog-api-key'],
      'google-token',
    );
    assert.equal(
      JSON.parse(String(calls[0]?.init?.body)).parameters.resolution,
      '1080p',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter submits Omni through interactions and waits for its file', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    return new Response(
      JSON.stringify(
        calls.length === 1
          ? { id: 'interaction-1', status: 'in_progress' }
          : calls.length === 2
            ? {
                id: 'interaction-1',
                status: 'completed',
                steps: [
                  {
                    type: 'model_output',
                    content: [
                      {
                        type: 'video',
                        uri: 'files/omni-1',
                      },
                    ],
                  },
                ],
              }
            : {
                name: 'files/omni-1',
                state: 'ACTIVE',
              },
      ),
      { status: 200 },
    );
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();
    const context = {
      requestId: 'video-2',
      userId: 'user-1',
      providerAccess: { apiKey: 'google-token' },
    };
    const submitted = await adapter.submitVideoGeneration?.(
      {
        model: 'gemini-omni-1.1-flash',
        prompt: 'A rolling wave',
        resolution: '720p',
      },
      context,
    );
    const polled = await adapter.getVideoGenerationJob?.(
      'omni:interaction-1',
      context,
    );

    assert.equal(submitted?.status, 'running');
    assert.equal(polled?.status, 'succeeded');
    assert.equal(
      calls[0]?.url,
      'https://generativelanguage.googleapis.com/v1beta/interactions',
    );
    assert.equal(
      JSON.parse(String(calls[0]?.init?.body)).response_format.type,
      'video',
    );
    assert.equal(
      calls[1]?.url,
      'https://generativelanguage.googleapis.com/v1beta/interactions/interaction-1',
    );
    assert.equal(
      calls[2]?.url,
      'https://generativelanguage.googleapis.com/v1beta/files/omni-1',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter rejects unsupported Omni frame interpolation before dispatch', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    throw new Error('Unexpected Google request.');
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();
    await assert.rejects(
      adapter.submitVideoGeneration(
        {
          model: 'gemini-omni-1.1-flash',
          prompt: 'A mountain sunrise',
          frameImages: [
            {
              frameType: 'last_frame',
              image: { type: 'data_url', url: 'data:image/png;base64,cG5n' },
            },
          ],
        },
        {
          requestId: 'video-invalid',
          userId: 'user-1',
          providerAccess: { apiKey: 'google-token' },
        },
      ),
      /does not support these video parameters/,
    );
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter downloads an Omni file when its URI is relative', async () => {
  const calls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL) => {
    calls.push(String(url));
    if (String(url).includes(':download')) {
      return new Response('video-bytes', { status: 200 });
    }
    if (String(url).endsWith('/files/omni-2')) {
      return new Response(JSON.stringify({ state: 'ACTIVE' }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        id: 'interaction-2',
        status: 'completed',
        steps: [
          {
            type: 'model_output',
            content: [{ type: 'video', uri: 'files/omni-2' }],
          },
        ],
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();
    const stream = await adapter.downloadVideoOutput?.(
      'omni:interaction-2',
      0,
      {
        requestId: 'video-download',
        userId: 'user-1',
        providerAccess: { apiKey: 'google-token' },
      },
    );

    assert.equal(await new Response(stream).text(), 'video-bytes');
    assert.equal(
      calls.at(-1),
      'https://generativelanguage.googleapis.com/v1beta/files/omni-2:download?alt=media',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Gemini Developer discovery follows pagination and preserves metadata', async (t) => {
  const calls = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, options: RequestInit) => {
      const parsed = new URL(url);
      assert.equal(parsed.pathname, '/v1beta/models');
      assert.equal(new Headers(options.headers).get('x-goog-api-key'), 'mock');
      return Response.json(
        parsed.searchParams.has('pageToken')
          ? {
              models: [
                {
                  name: 'models/gemini-2.5-flash-image',
                  supportedGenerationMethods: ['generateContent'],
                },
              ],
            }
          : {
              nextPageToken: 'next',
              models: [
                {
                  name: 'models/unknown-new-model',
                  supportedGenerationMethods: ['generateContent'],
                  version: '7',
                  inputTokenLimit: 4096,
                },
                {
                  name: 'models/gemini-2.5-flash',
                  supportedGenerationMethods: ['generateContent'],
                },
              ],
            },
      );
    },
  );
  const adapter = new GoogleProviderAdapter();
  const context = {
    requestId: 'discovery',
    userId: 'user',
    tenantId: 'tenant',
    providerAccess: { apiKey: 'mock' },
  };
  const models = await adapter.listModels(context);
  assert.equal(calls.mock.callCount(), 2);
  assert.equal(models[0]?.discovery?.version, '7');
  assert.equal(models[0]?.discovery?.inputTokenLimit, 4096);
  assert.equal(models[0]?.capabilities, undefined);
  assert.equal(models[0]?.discovery?.supportedOperations, undefined);
  assert.deepEqual(models[1]?.discovery?.supportedOperations, ['chat']);
  assert.deepEqual(models[1]?.discovery?.executableOperations, ['chat']);
  const catalog = await adapter.listImageCatalog(context);
  assert.equal(catalog.defaultModelId, 'gemini-2.5-flash-image');
  assert.equal(catalog.models.length, 1);
  assert.equal(calls.mock.callCount(), 2);
});

test('Google Cloud discovery keeps publisher visibility distinct from inference access', async (t) => {
  const calls = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, options: RequestInit) => {
      assert.equal(new URL(url).pathname, '/v1beta1/publishers/google/models');
      assert.equal(
        new Headers(options.headers).get('authorization'),
        'Bearer mock',
      );
      assert.equal(new Headers(options.headers).has('x-goog-api-key'), false);
      return Response.json({
        publisherModels: [
          {
            name: 'publishers/google/models/gemini-nano-banana-3',
            versionId: '1',
          },
        ],
      });
    },
  );
  const adapter = new GoogleProviderAdapter();
  const context = {
    requestId: 'discovery',
    userId: 'user',
    tenantId: 'tenant',
    providerAccess: {
      apiKey: 'mock',
      baseUrl:
        'https://aiplatform.googleapis.com/v1/projects/project-a/locations/global',
    },
  };
  const [model] = await adapter.listModels(context);
  assert.equal(model?.id, 'gemini-nano-banana-3');
  assert.equal(model?.discovery?.availability, 'unknown');
  await adapter.listModels({
    ...context,
    providerAccess: {
      ...context.providerAccess,
      baseUrl: context.providerAccess.baseUrl.replace('project-a', 'project-b'),
    },
  });
  assert.equal(calls.mock.callCount(), 2);
});

test('Nano Banana 3 uses native Cloud GenerateContent and returns a storage reference for 8K', async (t) => {
  const outputUriPrefix = 'gs://test-bucket/output/';
  const calls = t.mock.method(
    globalThis,
    'fetch',
    async (url: string, options: RequestInit) => {
      assert.equal(
        url,
        'https://aiplatform.googleapis.com/v1/projects/test-project/locations/global/publishers/google/models/gemini-nano-banana-3:generateContent',
      );
      assert.equal(
        new Headers(options.headers).get('authorization'),
        'Bearer mock',
      );
      const body = JSON.parse(String(options.body));
      assert.equal(body.generationConfig.imageConfig.imageSize, '8K');
      assert.equal(body.generationConfig.imageConfig.background, 'TRANSPARENT');
      assert.equal(body.outputConfig.outputUriPrefix, outputUriPrefix);
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                {
                  fileData: {
                    mimeType: 'image/png',
                    fileUri: outputUriPrefix + 'image.png',
                  },
                },
              ],
            },
          },
        ],
      });
    },
  );
  const adapter = new GoogleProviderAdapter();
  const context = {
    requestId: 'image',
    userId: 'user',
    providerAccess: {
      apiKey: 'mock',
      baseUrl:
        'https://aiplatform.googleapis.com/v1/projects/test-project/locations/global',
      googleCloudStoragePrefixes: [outputUriPrefix],
    },
  };
  const request = {
    model: 'gemini-nano-banana-3',
    prompt: 'A lamp',
    resolution: '8K',
    background: 'transparent',
    providerOptions: { google: { outputUriPrefix } },
  };
  const image = await adapter.generateImage(request, context);
  assert.deepEqual(image.images, [
    { mimeType: 'image/png', storageUri: outputUriPrefix + 'image.png' },
  ]);
  await assert.rejects(
    adapter.generateImage(
      {
        ...request,
        providerOptions: {
          google: { outputUriPrefix: 'gs://other-bucket/output/' },
        },
      },
      context,
    ),
    /allowed prefixes/,
  );
  await assert.rejects(
    adapter.generateImage(request, {
      ...context,
      providerAccess: { apiKey: 'mock' },
    }),
    /global OAuth/,
  );
  await assert.rejects(
    adapter.generateImage({ ...request, providerOptions: undefined }, context),
    /Cloud Storage/,
  );
  await assert.rejects(
    adapter.generateImage(
      { ...request, resolution: '1536x768', aspectRatio: '1:1' },
      context,
    ),
    /mutually exclusive/,
  );
  assert.equal(calls.mock.callCount(), 1);
});

test('Nano Banana 3 serializes a mask and marks the base among multiple image references', async (t) => {
  const fetchMock = t.mock.method(
    globalThis,
    'fetch',
    async (_url: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      const parts = body.contents[0].parts;
      assert.equal(parts.length, 4);
      assert.equal(parts[1].imageMetadata, undefined);
      assert.equal(parts[2].imageMetadata.referenceType, 'BASE_IMAGE');
      assert.equal(parts[3].imageMetadata.referenceType, 'MASK');
      assert.equal(parts[3].fileData.mimeType, 'image/png');
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                { inlineData: { mimeType: 'image/png', data: 'aW1hZ2U=' } },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 200 },
      });
    },
  );
  const adapter = new GoogleProviderAdapterTestDouble([]);
  const result = await adapter.editImage(
    {
      model: 'gemini-nano-banana-3',
      prompt: 'Change the wall color',
      images: [
        { type: 'data_url', url: 'data:image/png;base64,aW1hZ2U=' },
        { type: 'data_url', url: 'data:image/png;base64,aW1hZ2U=' },
      ],
      providerOptions: {
        google: {
          maskUri: 'gs://test-bucket/assets/mask.png',
          baseImageIndex: 1,
        },
      },
    },
    {
      requestId: 'edit',
      userId: 'user',
      providerAccess: {
        apiKey: 'mock',
        baseUrl:
          'https://aiplatform.googleapis.com/v1/projects/test-project/locations/global',
        googleCloudStoragePrefixes: ['gs://test-bucket/assets/'],
      },
    },
  );
  assert.equal(result.images[0]?.mimeType, 'image/png');
  assert.equal(result.usage?.promptTokens, 100);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('GoogleProviderAdapter sends chat requests to the Gemini OpenAI-compatible chat completions endpoint', async () => {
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
              content: 'hello from gemini',
            },
          },
        ],
        usage: {
          prompt_tokens: 8,
          completion_tokens: 11,
          total_tokens: 19,
        },
      }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();
    const response = await adapter.chat(
      {
        model: 'gemini-2.5-pro',
        messages: [{ role: 'user', content: 'hello' }],
      },
      {
        requestId: 'request-1',
        userId: 'user-1',
        providerAccess: { apiKey: 'google-token' },
      },
    );

    assert.equal(
      calls[0]?.url,
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    );
    assert.equal(response.providerId, 'google');
    assert.equal(response.model, 'gemini-2.5-pro');
    assert.equal(response.message.content, 'hello from gemini');

    await adapter.chat(
      {
        model: 'gemini-2.5-flash',
        reasoning: { enabled: false },
        messages: [{ role: 'user', content: 'hello' }],
      },
      {
        requestId: 'request-2',
        userId: 'user-1',
        providerAccess: { apiKey: 'google-token' },
      },
    );
    assert.equal(
      JSON.parse(String(calls[1]?.init?.body)).reasoning_effort,
      'none',
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter forwards multimodal chat content blocks unchanged', async () => {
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
              content: 'hello from gemini',
            },
          },
        ],
      }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();
    await adapter.chat(
      {
        model: 'gemini-2.5-pro',
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Explain this image.',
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
        providerAccess: { apiKey: 'google-token' },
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
            text: 'Explain this image.',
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

test('GoogleProviderAdapter sends native image generation requests to Gemini generateContent', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(
      JSON.stringify({
        responseId: 'response-1',
        modelVersion: 'gemini-3-pro-image-preview-2026-04-01',
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'image/png',
                    data: 'base64-image-1',
                  },
                },
                {
                  text: 'Generated with Nano Banana Pro',
                },
              ],
            },
          },
        ],
      }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();
    const response = await adapter.generateImage(
      {
        model: 'gemini-3-pro-image-preview',
        prompt: 'A premium skincare product shot on marble',
        n: 2,
        aspectRatio: '4:5',
        responseFormat: 'b64_json',
        resolution: '4K',
      },
      {
        requestId: 'request-1',
        userId: 'user-1',
        providerAccess: { apiKey: 'google-token' },
      },
    );

    assert.equal(
      calls[0]?.url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image-preview:generateContent',
    );
    assert.equal(
      (calls[0]?.init?.headers as Record<string, string>)['x-goog-api-key'],
      'google-token',
    );
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      contents: [
        {
          role: 'user',
          parts: [{ text: 'A premium skincare product shot on marble' }],
        },
      ],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        candidateCount: 2,
        imageConfig: {
          aspectRatio: '4:5',
          imageSize: '4K',
        },
      },
    });
    assert.equal(response.images[0]?.b64Json, 'base64-image-1');
    assert.equal(response.images[0]?.mimeType, 'image/png');
    assert.deepEqual(response.providerMetadata, {
      modelVersion: 'gemini-3-pro-image-preview-2026-04-01',
      responseId: 'response-1',
      promptFeedback: undefined,
      textOutputs: ['Generated with Nano Banana Pro'],
      usageMetadata: undefined,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter sends image edit requests with data URL references to Gemini generateContent', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'image/png',
                    data: 'base64-edited-image',
                  },
                },
              ],
            },
          },
        ],
      }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();
    const response = await adapter.editImage(
      {
        model: 'gemini-2.5-flash-image',
        prompt: 'Put this logo on the shirt',
        images: [
          {
            type: 'data_url',
            url: 'data:image/png;base64,abc123',
            mimeType: 'image/png',
          },
        ],
        responseFormat: 'b64_json',
        resolution: '1K',
      },
      {
        requestId: 'request-2',
        userId: 'user-1',
        providerAccess: { apiKey: 'google-token' },
      },
    );

    assert.equal(
      calls[0]?.url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
    );
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), {
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Put this logo on the shirt' },
            {
              inline_data: {
                mime_type: 'image/png',
                data: 'abc123',
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: {
          imageSize: '1K',
        },
      },
    });
    assert.equal(response.images[0]?.b64Json, 'base64-edited-image');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter fetches a remote HTTPS image reference before calling Gemini generateContent', async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });

    if (String(url) === 'https://example.com/reference.png') {
      return new Response(Buffer.from('remote-image-bytes'), {
        status: 200,
        headers: {
          'content-type': 'image/png',
          'content-length': String(Buffer.byteLength('remote-image-bytes')),
        },
      });
    }

    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'image/png',
                    data: 'base64-edited-image',
                  },
                },
              ],
            },
          },
        ],
      }),
      {
        status: 200,
        headers: { 'content-type': 'application/json' },
      },
    );
  }) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapterTestDouble([
      { address: '93.184.216.34', family: 4 },
    ]);
    const response = await adapter.editImage(
      {
        model: 'gemini-2.5-flash-image',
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
        providerAccess: { apiKey: 'google-token' },
      },
    );

    assert.equal(calls[0]?.url, 'https://example.com/reference.png');
    assert.equal(
      calls[1]?.url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent',
    );
    assert.deepEqual(JSON.parse(String(calls[1]?.init?.body)), {
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Edit this image' },
            {
              inline_data: {
                mime_type: 'image/png',
                data: Buffer.from('remote-image-bytes').toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: {},
      },
    });
    assert.equal(response.images[0]?.b64Json, 'base64-edited-image');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter rejects insecure remote image URLs', async () => {
  const adapter = new GoogleProviderAdapter();

  await assert.rejects(
    () =>
      adapter.editImage(
        {
          model: 'gemini-2.5-flash-image',
          prompt: 'Edit this image',
          images: [
            {
              type: 'image_url',
              url: 'http://example.com/reference.png',
            },
          ],
          responseFormat: 'b64_json',
        },
        {
          requestId: 'request-4',
          userId: 'user-1',
          providerAccess: { apiKey: 'google-token' },
        },
      ),
    /require HTTPS/,
  );
});

test('GoogleProviderAdapter rejects private or local remote image targets', async () => {
  const adapter = new GoogleProviderAdapterTestDouble([
    { address: '127.0.0.1', family: 4 },
  ]);

  await assert.rejects(
    () =>
      adapter.editImage(
        {
          model: 'gemini-2.5-flash-image',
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
          requestId: 'request-5',
          userId: 'user-1',
          providerAccess: { apiKey: 'google-token' },
        },
      ),
    /cannot resolve to private or local IP ranges/,
  );
});

test('GoogleProviderAdapter rejects remote image responses with unsupported MIME types', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response('not-an-image', {
      status: 200,
      headers: {
        'content-type': 'text/plain',
        'content-length': String(Buffer.byteLength('not-an-image')),
      },
    })) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapterTestDouble([
      { address: '93.184.216.34', family: 4 },
    ]);

    await assert.rejects(
      () =>
        adapter.editImage(
          {
            model: 'gemini-2.5-flash-image',
            prompt: 'Edit this image',
            images: [
              {
                type: 'image_url',
                url: 'https://example.com/reference.txt',
              },
            ],
            responseFormat: 'b64_json',
          },
          {
            requestId: 'request-6',
            userId: 'user-1',
            providerAccess: { apiKey: 'google-token' },
          },
        ),
      /supported image MIME type/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter formats quota exceeded errors for image requests', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        error: {
          code: 429,
          message:
            'You exceeded your current quota, please check your plan and billing details.\nPlease retry in 27.638094876s.',
          status: 'RESOURCE_EXHAUSTED',
          details: [
            {
              '@type': 'type.googleapis.com/google.rpc.Help',
              links: [
                {
                  description: 'Learn more about Gemini API quotas',
                  url: 'https://ai.google.dev/gemini-api/docs/rate-limits',
                },
              ],
            },
            {
              '@type': 'type.googleapis.com/google.rpc.RetryInfo',
              retryDelay: '27s',
            },
          ],
        },
      }),
      {
        status: 429,
        headers: { 'content-type': 'application/json' },
      },
    )) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();

    await assert.rejects(
      () =>
        adapter.generateImage(
          {
            model: 'gemini-2.5-flash-image',
            prompt: 'A product shot',
            responseFormat: 'b64_json',
          },
          {
            requestId: 'request-7',
            userId: 'user-1',
            providerAccess: { apiKey: 'google-token' },
          },
        ),
      /Google Gemini quota exceeded \(RESOURCE_EXHAUSTED\).*Retry in 27s.*rate-limits/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('GoogleProviderAdapter formats temporary high-demand image errors', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        error: {
          code: 503,
          message:
            'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.',
          status: 'UNAVAILABLE',
        },
      }),
      {
        status: 503,
        headers: { 'content-type': 'application/json' },
      },
    )) as typeof fetch;

  try {
    const adapter = new GoogleProviderAdapter();

    await assert.rejects(
      () =>
        adapter.generateImage(
          {
            model: 'gemini-2.5-flash-image',
            prompt: 'A product shot',
            responseFormat: 'b64_json',
          },
          {
            requestId: 'request-8',
            userId: 'user-1',
            providerAccess: { apiKey: 'google-token' },
          },
        ),
      /Google Gemini is temporarily unavailable due to high demand \(UNAVAILABLE\).*Please try again later\./,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
