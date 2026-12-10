import assert from 'node:assert/strict';
import test from 'node:test';

import { buildXAiVideoGenerationRequest } from './request-mapper.js';

test('Video 1.5 maps pinned frames, keyframes and preset voices', async () => {
  const mapped = await buildXAiVideoGenerationRequest({
    model: 'grok-imagine-video-1.5',
    prompt: 'A character tells a story',
    resolution: '720p',
    durationSeconds: 6,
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
    prompt: 'A character tells a story',
    resolution: '720p',
    duration: 6,
    image: { url: 'https://example.com/start.png' },
    last_frame: { url: 'https://example.com/end.png' },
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

test('buildXAiVideoGenerationRequest maps reference-to-video requests to reference_images payloads', async () => {
  const mapped = await buildXAiVideoGenerationRequest({
    model: 'grok-imagine-video',
    prompt: 'Blend these references into a cinematic video',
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
      prompt: 'Blend these references into a cinematic video',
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
