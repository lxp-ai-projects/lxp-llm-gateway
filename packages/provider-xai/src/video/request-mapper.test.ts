import assert from 'node:assert/strict';
import test from 'node:test';

import { buildXAiVideoGenerationRequest } from './request-mapper.js';

test('Video 1.5 maps pinned frames, keyframes and preset voices', async () => {
  const mapped = await buildXAiVideoGenerationRequest({
    model: 'grok-imagine-video-1.5',
    prompt: '@image1 tells a story',
    resolution: '720p',
    durationSeconds: 6,
    referenceImages: [{ type: 'image_url', url: 'https://example.com/character.png' }],
    frameImages: [
      {
        frameType: 'first_frame',
        image: { type: 'image_url', url: 'https://example.com/start.png' },
      },
      {
        frameType: 'last_frame',
        image: { type: 'image_url', url: 'https://example.com/end.png' },
      },
    ],
    providerOptions: {
      xai: {
        presetVoiceIds: ['eve'],
        keyframes: [
          { imageUrl: 'https://example.com/middle.png', timestampSeconds: 3 },
        ],
      },
    },
  });
  assert.deepEqual(mapped.body, {
    model: 'grok-imagine-video-1.5',
    prompt: '<IMAGE_1> tells a story',
    resolution: '720p',
    duration: 6,
    image: { url: 'https://example.com/start.png' },
    last_frame: { url: 'https://example.com/end.png' },
    reference_images: [{ url: 'https://example.com/character.png' }],
    keyframes: [
      { image: { url: 'https://example.com/middle.png' }, timestamp_s: 3 },
    ],
    reference_audios: [{ voice_id: 'eve' }],
  });
});

test('Video 1.5 Lite accepts 1080p text generation and rejects reference mode', async () => {
  const request = {
    model: 'grok-imagine-video-1.5-lite',
    prompt: 'A landscape',
    resolution: '1080p',
  };
  const mapped = await buildXAiVideoGenerationRequest(request);
  assert.equal(mapped.endpoint, '/videos/generations');
  assert.ok('resolution' in mapped.body);
  assert.equal(mapped.body.resolution, '1080p');
  await assert.rejects(
    buildXAiVideoGenerationRequest({
      ...request,
      providerOptions: {
        xai: {
          mode: 'reference-to-video',
          referenceImageUrls: ['https://example.com/ref.png'],
        },
      },
    }),
    /single-image/,
  );
  await assert.rejects(
    buildXAiVideoGenerationRequest({
      ...request,
      model: 'grok-imagine-video-1.5',
      providerOptions: {
        xai: {
          mode: 'reference-to-video',
          referenceImageUrls: ['https://example.com/ref.png'],
        },
      },
    }),
    /resolution/,
  );
});

test('buildXAiVideoGenerationRequest maps image-to-video requests to image payloads', async () => {
  const mapped = await buildXAiVideoGenerationRequest({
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
  });

  assert.deepEqual(mapped, {
    endpoint: '/videos/generations',
    body: {
      model: 'grok-imagine-video',
      prompt: 'Animate the portrait with subtle motion',
      image: {
        url: 'https://example.com/reference.png',
      },
      duration: 5,
      resolution: '480p',
    },
  });
});

test('buildXAiVideoGenerationRequest maps references and prompt mentions in request order', async () => {
  const mapped = await buildXAiVideoGenerationRequest({
    model: 'grok-imagine-video',
    prompt: 'Blend @image2 with @image1',
    referenceImages: [
      {
        type: 'image_url',
        url: 'https://example.com/reference-1.png',
      },
      {
        type: 'image_url',
        url: 'https://example.com/reference-2.png',
      },
    ],
  });

  assert.deepEqual(mapped, {
    endpoint: '/videos/generations',
    body: {
      model: 'grok-imagine-video',
      prompt: 'Blend <IMAGE_1> with <IMAGE_0>',
      reference_images: [
        { url: 'https://example.com/reference-1.png' },
        { url: 'https://example.com/reference-2.png' },
      ],
    },
  });
});

test('buildXAiVideoGenerationRequest maps extend-video provider options to the extensions endpoint', async () => {
  const mapped = await buildXAiVideoGenerationRequest({
    model: 'grok-imagine-video',
    prompt: 'Extend the clip with a gentle outro',
    durationSeconds: 8,
    providerOptions: {
      xai: {
        mode: 'extend-video',
        videoUrl: 'https://example.com/input.mp4',
      },
    },
  });

  assert.deepEqual(mapped, {
    endpoint: '/videos/extensions',
    body: {
      model: 'grok-imagine-video',
      prompt: 'Extend the clip with a gentle outro',
      duration: 8,
      video: {
        url: 'https://example.com/input.mp4',
      },
    },
  });
});

test('legacy edit and extension have separate payload and duration rules', async () => {
  const model = 'grok-imagine-video';
  const videoUrl = 'https://example.com/clip.mp4';
  const base = { model, prompt: 'change lighting' };
  const edit = { ...base, providerOptions: { xai: { mode: 'edit-video', videoUrl } } };
  assert.deepEqual(await buildXAiVideoGenerationRequest(edit), {
    endpoint: '/videos/edits', body: { ...base, video: { url: videoUrl } },
  });
  await assert.rejects(buildXAiVideoGenerationRequest({ ...edit, resolution: '720p' }), /parameters/);
  await assert.rejects(buildXAiVideoGenerationRequest({ ...edit, durationSeconds: 2 }), /duration/);
  for (const durationSeconds of [1, 11]) {
    await assert.rejects(buildXAiVideoGenerationRequest({
      ...base, durationSeconds, providerOptions: { xai: { mode: 'extend-video', videoUrl } },
    }), /duration/);
  }
  for (const suffix of ['-1.5', '-1.5-lite']) {
    await assert.rejects(buildXAiVideoGenerationRequest({ ...edit, model: model + suffix }), /require/);
  }
});

test('reference constraints reject excessive images before URL validation and limit legacy duration', async () => {
  let checks = 0;
  for (const [model, max] of [['grok-imagine-video-1.5', 14], ['grok-imagine-video-1.5-lite', 1], ['grok-imagine-video', 7]] as const) {
    const referenceImages = Array.from({ length: max + 1 }, () => ({ type: 'image_url' as const, url: 'https://example.com/a' }));
    const request = { model, prompt: 'scene', referenceImages };
    await assert.rejects(buildXAiVideoGenerationRequest(request, async () => { checks++; }), /Too many/);
    referenceImages.pop();
    await buildXAiVideoGenerationRequest({ ...request, durationSeconds: max === 7 ? 10 : 15 });
    if (max === 7) await assert.rejects(buildXAiVideoGenerationRequest({ ...request, durationSeconds: 11 }), /duration/);
  }
  assert.equal(checks, 0);
});

test('1.5 rejects conflicting keyframes, voice settings and reference resolution', async () => {
  const request = { model: 'grok-imagine-video-1.5', prompt: 'scene', durationSeconds: 5 };
  for (const timestamps of [[0], [5], [2, 2.05], [1, 2, 3, 4, 4.5]]) {
    const keyframes = timestamps.map(timestampSeconds => ({ timestampSeconds, imageUrl: 'https://example.com/frame' }));
    await assert.rejects(buildXAiVideoGenerationRequest({ ...request, providerOptions: { xai: { keyframes } } }), /keyframes/);
  }
  const voice = { ...request, providerOptions: { xai: { presetVoiceIds: ['eve'] } } };
  await assert.rejects(buildXAiVideoGenerationRequest({ ...voice, generateAudio: false }), /voices/);
  await assert.rejects(buildXAiVideoGenerationRequest({ ...voice, resolution: '1080p' }), /resolution/);
  await assert.rejects(buildXAiVideoGenerationRequest({ ...voice, model: request.model + '-lite' }), /voices/);
});
