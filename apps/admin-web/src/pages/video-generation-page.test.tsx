import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { VIDEO_LAB_DRAFT_STORAGE_KEY } from '../features/video-lab/use-video-lab';
import { renderWithProviders } from '../test/test-utils';
import { VideoGenerationPage } from './video-generation-page';

const {
  cancelVideoJobMock,
  deleteVideoJobMock,
  generateVideoMock,
  getImageAssetsMock,
  getVideoCatalogMock,
  getVideoHistoryMock,
  getVideoJobMock,
  uploadImageAssetMock,
} = vi.hoisted(() => ({
  cancelVideoJobMock: vi.fn(async (jobId: string) => ({
    id: jobId,
    requestId: 'request-video-cancelled-1',
    providerId: 'openrouter',
    model: 'openrouter/kling-v1',
    prompt: 'Hold on the lantern in the rain',
    status: 'cancelled' as const,
    createdAt: '2026-05-07T12:00:00.000Z',
    cancelledAt: '2026-05-07T12:01:00.000Z',
    request: {
      providerId: 'openrouter',
      model: 'openrouter/kling-v1',
      prompt: 'Hold on the lantern in the rain',
      durationSeconds: 5,
      aspectRatio: '16:9',
      resolution: '720p',
      size: '1280x720',
      referenceImages: [],
    },
    providerMetadata: {
      id: jobId,
      generationId: 'or-generation-cancelled-1',
      pollingUrl: `https://openrouter.ai/api/v1/videos/${jobId}`,
      credentialScopeUsed: 'user',
      upstreamStatus: 'cancelled',
      usage: {
        cost: 0.18,
      },
    },
    outputs: [],
  })),
  deleteVideoJobMock: vi.fn(async () => ({ deleted: true as const })),
  generateVideoMock: vi.fn(async () => ({
    id: 'video-job-1',
    requestId: 'request-video-1',
    providerId: 'openrouter',
    model: 'openrouter/kling-v1',
    prompt: 'Animate the still image with subtle camera drift',
    status: 'queued' as const,
    createdAt: '2026-05-07T12:00:00.000Z',
    request: {
      providerId: 'openrouter',
      model: 'openrouter/kling-v1',
      prompt: 'Animate the still image with subtle camera drift',
      durationSeconds: 5,
      aspectRatio: '16:9',
      resolution: '720p',
      size: '1280x720',
      referenceImages: [],
    },
    providerMetadata: {
      id: 'provider-job-1',
      generationId: 'or-generation-1',
      pollingUrl: 'https://openrouter.ai/api/v1/videos/provider-job-1',
      credentialScopeUsed: 'user',
      upstreamStatus: 'pending',
      usage: {
        cost: 0.25,
      },
    },
    outputs: [],
  })),
  getImageAssetsMock: vi.fn(async () => ({
    items: [
      {
        id: 'asset-upload-catalog-1',
        label: 'Storyboard still',
        mimeType: 'image/png',
        contentUrl: '/api/v1/images/assets/asset-upload-catalog-1/content',
        sourceType: 'upload' as const,
        saved: false,
        createdAt: '2026-05-07T11:55:00.000Z',
      },
    ],
  })),
  getVideoCatalogMock: vi.fn(async () => ({
    providers: [
      {
        providerId: 'openrouter',
        displayName: 'OpenRouter',
        defaultModelId: 'openrouter/kling-v1',
        models: [
          {
            id: 'openrouter/kling-v1',
            displayName: 'Kling v1',
            family: {
              familyId: 'kling',
              profileId: 'kling-video-family',
              modality: 'video',
              displayName: 'Kling Video',
              summary:
                'Reusable Kling-family video capability profile for direct and aggregator transports.',
              video: {
                generationModes: [
                  'text-to-video',
                  'image-to-video',
                  'multi-image-to-video',
                  'video-extension',
                  'lip-sync',
                ],
                inputRequirements: [
                  {
                    mode: 'text-to-video',
                    maxReferenceImages: 0,
                    minReferenceImages: 0,
                    supportsReferenceImages: false,
                  },
                  {
                    mode: 'image-to-video',
                    maxReferenceImages: 1,
                    minReferenceImages: 1,
                    supportsReferenceImages: true,
                  },
                  {
                    mode: 'multi-image-to-video',
                    maxReferenceImages: 4,
                    minReferenceImages: 2,
                    supportsReferenceImages: true,
                  },
                ],
                durationConstraint: {
                  allowedValues: [5, 10],
                  defaultSeconds: 5,
                },
                aspectRatioConstraint: {
                  allowedValues: ['16:9', '9:16'],
                  defaultValue: '16:9',
                },
                resolutionConstraint: {
                  allowedValues: ['720p', '1080p'],
                  defaultValue: '720p',
                },
                audioSupport: {
                  supportsGeneration: true,
                },
              },
            },
            capabilities: {
              supportsVideoGeneration: true,
              supportsVideoReferenceImages: true,
              supportsVideoAudioGeneration: true,
              supportedVideoAspectRatios: [
                { value: '16:9', label: '16:9' },
                { value: '9:16', label: '9:16' },
              ],
              supportedVideoResolutions: [
                { value: '720p', label: '720p' },
                { value: '1080p', label: '1080p' },
              ],
              supportedVideoSizes: [{ value: '1280x720', label: '1280 x 720' }],
              supportedVideoDurations: [
                { value: 5, label: '5 seconds' },
                { value: 10, label: '10 seconds' },
              ],
              maxReferenceImagesPerRequest: 3,
              videoDefaults: {
                durationSeconds: 5,
                aspectRatio: '16:9',
                resolution: '720p',
                size: '1280x720',
                generateAudio: false,
              },
            },
          },
        ],
      },
      {
        providerId: 'xai',
        displayName: 'xAI',
        defaultModelId: 'grok-video-1',
        models: [
          {
            id: 'grok-video-1',
            displayName: 'Grok Video 1',
            capabilities: {
              supportsVideoGeneration: true,
              supportsVideoReferenceImages: false,
              supportedVideoDurations: [{ value: 5, label: '5 seconds' }],
              videoDefaults: {
                durationSeconds: 5,
              },
            },
          },
        ],
      },
    ],
  })),
  getVideoHistoryMock: vi.fn(async (page = 1) => ({
    items: [
      {
        id: `history-video-job-${page}`,
        requestId: `request-history-video-${page}`,
        providerId: 'openrouter',
        model: 'openrouter/kling-v1',
        prompt: `History video prompt ${page}`,
        status: 'succeeded' as const,
        createdAt: '2026-05-07T11:30:00.000Z',
        completedAt: '2026-05-07T11:31:10.000Z',
        durationMs: 70000,
        request: {
          providerId: 'openrouter',
          model: 'openrouter/kling-v1',
          prompt: `History video prompt ${page}`,
          durationSeconds: 5,
          aspectRatio: '16:9',
          resolution: '720p',
          size: '1280x720',
          referenceImages: [],
        },
        providerMetadata: {
          id: `provider-history-video-job-${page}`,
          generationId: `or-history-generation-${page}`,
          pollingUrl: `https://openrouter.ai/api/v1/videos/provider-history-video-job-${page}`,
          credentialScopeUsed: 'user',
          upstreamStatus: 'completed',
          usage: {
            cost: 0.42,
          },
        },
        outputs: [
          {
            assetId: `history-video-asset-${page}`,
            contentUrl: `/api/v1/videos/assets/history-video-asset-${page}/content`,
            mimeType: 'video/mp4',
            width: 1280,
            height: 720,
            durationSeconds: 5,
            byteSize: 1048576,
          },
        ],
      },
    ],
    page,
    pageSize: 10,
    totalItems: 12,
    totalPages: 2,
  })),
  getVideoJobMock: vi.fn(async (jobId: string) => ({
    id: jobId,
    requestId: 'request-video-1',
    providerId: 'openrouter',
    model: 'openrouter/kling-v1',
    prompt: 'Animate the still image with subtle camera drift',
    status: 'succeeded' as const,
    createdAt: '2026-05-07T12:00:00.000Z',
    completedAt: '2026-05-07T12:00:09.000Z',
    durationMs: 9000,
    request: {
      providerId: 'openrouter',
      model: 'openrouter/kling-v1',
      prompt: 'Animate the still image with subtle camera drift',
      durationSeconds: 5,
      aspectRatio: '16:9',
      resolution: '720p',
      size: '1280x720',
      referenceImages: [{ type: 'asset', assetId: 'asset-upload-1' }],
    },
    providerMetadata: {
      id: jobId,
      generationId: 'or-generation-succeeded-1',
      pollingUrl: `https://openrouter.ai/api/v1/videos/${jobId}`,
      credentialScopeUsed: 'user',
      upstreamStatus: 'completed',
      usage: {
        cost: 0.31,
      },
    },
    outputs: [
      {
        assetId: 'video-output-1',
        contentUrl: '/api/v1/videos/assets/video-output-1/content',
        mimeType: 'video/mp4',
        width: 1280,
        height: 720,
        durationSeconds: 5,
        byteSize: 2097152,
      },
    ],
  })),
  uploadImageAssetMock: vi.fn(async () => ({
    asset: {
      id: 'asset-upload-1',
      label: 'upload.png',
      mimeType: 'image/png',
      contentUrl: '/api/v1/images/assets/asset-upload-1/content',
      sourceType: 'upload' as const,
      saved: false,
      createdAt: '2026-05-07T12:00:00.000Z',
    },
  })),
}));

vi.mock('../lib/api-client', async () => {
  const actual = await vi.importActual('../lib/api-client');
  return {
    ...actual,
    adminApiClient: { getSession: async () => ({ userUuid: 'user-1', activeTenantId: 'tenant-1' }) },
    gatewayApiClient: {
      getVideoCatalog: getVideoCatalogMock,
      getImageAssets: getImageAssetsMock,
      getVideoHistory: getVideoHistoryMock,
      generateVideo: generateVideoMock,
      getVideoJob: getVideoJobMock,
      cancelVideoJob: cancelVideoJobMock,
      deleteVideoJob: deleteVideoJobMock,
      uploadImageAsset: uploadImageAssetMock,
    },
  };
});

beforeEach(() => {
  cancelVideoJobMock.mockClear();
  deleteVideoJobMock.mockClear();
  generateVideoMock.mockClear();
  getImageAssetsMock.mockClear();
  getVideoCatalogMock.mockClear();
  getVideoHistoryMock.mockClear();
  getVideoJobMock.mockClear();
  uploadImageAssetMock.mockClear();
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

test('VideoGenerationPage renders providers, request controls, and history from the backend catalog', async () => {
  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  await waitFor(() => expect(getVideoCatalogMock).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(getImageAssetsMock).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(getVideoHistoryMock).toHaveBeenCalledTimes(1));

  expect(screen.getByTestId('video-provider-select')).toBeInTheDocument();
  expect(screen.getByTestId('video-model-select')).toBeInTheDocument();
  expect(screen.getByTestId('video-duration-select')).toBeInTheDocument();
  expect(screen.getByText('Kling Video')).toBeInTheDocument();
  expect(screen.getAllByText('text-to-video').length).toBeGreaterThan(0);
  expect(screen.getByText('No video job yet')).toBeInTheDocument();
  expect(screen.getByText('Video history')).toBeInTheDocument();
  expect(screen.getByText('Uploaded reference catalog')).toBeInTheDocument();
  expect(
    screen.getByTestId('video-reference-catalog-open'),
  ).toBeInTheDocument();
});

test('VideoGenerationPage sends Google explicitly and does not show an old xAI job after a failed attempt', async () => {
  const user = userEvent.setup();
  window.localStorage.setItem(
    VIDEO_LAB_DRAFT_STORAGE_KEY,
    JSON.stringify({ activeJobId: 'old-xai-job' }),
  );
  getVideoCatalogMock.mockResolvedValueOnce({
    providers: [
      {
        providerId: 'xai',
        displayName: 'xAI',
        defaultModelId: 'grok-video-1',
        models: [{ id: 'grok-video-1', displayName: 'Grok Video 1' }],
      },
      {
        providerId: 'google',
        displayName: 'Google Gemini',
        defaultModelId: 'veo-3.1-generate-preview',
        models: [{ id: 'veo-3.1-generate-preview', displayName: 'Veo 3.1' }],
      },
    ],
  } as never);
  getVideoJobMock.mockResolvedValueOnce({
    id: 'old-xai-job',
    requestId: 'old-xai-request',
    providerId: 'xai',
    model: 'grok-video-1',
    prompt: 'Old prompt',
    status: 'failed',
    createdAt: '2026-05-07T12:00:00.000Z',
    outputs: [],
  } as never);
  generateVideoMock.mockRejectedValueOnce(new Error('Google request failed'));

  renderWithProviders(<VideoGenerationPage />);
  expect(
    await screen.findByText('old-xai-request', { exact: false }),
  ).toBeInTheDocument();
  const catalog = await getVideoCatalogMock.mock.results[0]?.value;
  expect(
    catalog.providers.map(
      (provider: { providerId: string }) => provider.providerId,
    ),
  ).toContain('google');

  const providerSelect = screen.getByTestId('video-provider-select');
  await user.click(providerSelect);
  await user.keyboard('{ArrowDown}{Enter}');
  await waitFor(() => expect(providerSelect).toHaveValue('Google Gemini'));
  await waitFor(() =>
    expect(screen.getByTestId('video-model-select')).toHaveValue('Veo 3.1'),
  );
  fireEvent.change(screen.getByLabelText('Prompt'), {
    target: { value: 'A mountain sunrise' },
  });
  await user.click(screen.getByTestId('video-submit'));

  await waitFor(() =>
    expect(generateVideoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        providerId: 'google',
        model: 'veo-3.1-generate-preview',
      }),
    ),
  );
  expect(await screen.findByText('Video request failed')).toBeInTheDocument();
  expect(screen.getByText('No video job yet')).toBeInTheDocument();
});

test('VideoGenerationPage shows submission progress while the provider request is pending', async () => {
  const user = userEvent.setup();
  const defaultGenerate = generateVideoMock.getMockImplementation()!;
  let finishSubmission!: () => void;
  generateVideoMock.mockImplementationOnce(async () => {
    await new Promise<void>((resolve) => {
      finishSubmission = resolve;
    });
    return defaultGenerate();
  });

  renderWithProviders(<VideoGenerationPage />);
  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  fireEvent.change(screen.getByLabelText('Prompt'), {
    target: { value: 'A mountain sunrise' },
  });
  await user.click(screen.getByTestId('video-submit'));

  expect(
    await screen.findByText('Submitting video request'),
  ).toBeInTheDocument();
  expect(screen.queryByText('No video job yet')).not.toBeInTheDocument();
  finishSubmission();
  expect(
    await screen.findByText('request-video-1', { exact: false }),
  ).toBeInTheDocument();
});

test('VideoGenerationPage inserts a selected reference mention by mouse', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);
  const referenceInput = await screen.findByTestId('video-reference-url-input');
  for (const name of ['first', 'second']) {
    fireEvent.change(referenceInput, { target: { value: `https://example.com/${name}.png` } });
    await user.click(screen.getByTestId('video-add-reference-url'));
  }

  const prompt = screen.getByTestId('video-prompt-input');
  await user.click(prompt);
  fireEvent.change(prompt, { target: { value: 'Use @ for the opening' } });
  (prompt as HTMLTextAreaElement).setSelectionRange(5, 5);
  fireEvent.select(prompt);
  await user.click(await screen.findByRole('option', { name: /@image2/ }));
  expect(prompt).toHaveValue('Use @image2 for the opening');
  expect(prompt).toHaveFocus();
  expect(screen.queryByRole('listbox', { name: 'Selected reference images' })).not.toBeInTheDocument();
});

test('VideoGenerationPage restores the saved draft after a remount-like refresh', async () => {
  window.localStorage.setItem(
    VIDEO_LAB_DRAFT_STORAGE_KEY,
    JSON.stringify({
      providerId: 'openrouter',
      modelId: 'openrouter/kling-v1',
      prompt: 'Return to this cinematic draft later',
      durationSeconds: '10',
      aspectRatio: '9:16',
      resolution: '1080p',
      size: '1280x720',
      generateAudio: true,
      referenceUrl: 'https://example.com/reference-frame.png',
      references: [
        {
          id: 'reference-1',
          kind: 'image_url',
          url: 'https://example.com/reference-frame.png',
          label: 'https://example.com/reference-frame.png',
          previewUrl: 'https://example.com/reference-frame.png',
        },
      ],
    }),
  );

  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  expect(
    await screen.findByDisplayValue('Return to this cinematic draft later'),
  ).toBeInTheDocument();
  expect(
    screen.getByDisplayValue('https://example.com/reference-frame.png'),
  ).toBeInTheDocument();
  expect(screen.getAllByText('1 / 3 selected').length).toBeGreaterThan(0);
});

test('VideoGenerationPage turns pasted data URLs into reusable image assets before video submission', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  fireEvent.change(screen.getByTestId('video-reference-url-input'), {
    target: { value: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABA...' },
  });
  await user.click(screen.getByTestId('video-add-reference-url'));

  await waitFor(() =>
    expect(uploadImageAssetMock).toHaveBeenCalledWith({
      dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABA...',
      label: 'Pasted reference image',
    }),
  );
  expect((await screen.findAllByText('upload.png')).length).toBeGreaterThan(0);

  fireEvent.change(screen.getByLabelText('Prompt'), {
    target: { value: 'Animate the portrait with a gentle push-in' },
  });
  await user.click(screen.getByTestId('video-submit'));

  await waitFor(() =>
    expect(generateVideoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        referenceImages: [{ type: 'asset', assetId: 'asset-upload-1' }],
      }),
    ),
  );
});

test('VideoGenerationPage lets a long URL reference be removed from the selected list', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  fireEvent.change(screen.getByTestId('video-reference-url-input'), {
    target: {
      value:
        'https://example.com/reference/super/long/path/that/should/not/hide/the/remove/action/frame-preview-image.jpg',
    },
  });
  await user.click(screen.getByTestId('video-add-reference-url'));

  expect(screen.getAllByText('1 / 3 selected').length).toBeGreaterThan(0);
  await user.click(screen.getByRole('button', { name: 'Remove' }));

  await waitFor(() => {
    expect(screen.getAllByText('0 / 3 selected').length).toBeGreaterThan(0);
  });
});

test('VideoGenerationPage submits an image-to-video job using a selected uploaded asset and then shows the ingested result', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  const file = new File(['image-bytes'], 'sample.png', { type: 'image/png' });
  await user.upload(screen.getByTestId('video-reference-upload-input'), file);
  await screen.findByText('upload.png');
  fireEvent.change(screen.getByLabelText('Prompt'), {
    target: { value: 'Animate the still image with subtle camera drift' },
  });

  await user.click(screen.getByTestId('video-submit'));

  await waitFor(() =>
    expect(generateVideoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        providerId: 'openrouter',
        model: 'openrouter/kling-v1',
        prompt: 'Animate the still image with subtle camera drift',
        referenceImages: [{ type: 'asset', assetId: 'asset-upload-1' }],
      }),
    ),
  );
  expect(screen.getAllByText('image-to-video').length).toBeGreaterThan(0);
  expect(await screen.findAllByText('Output 1')).not.toHaveLength(0);
  expect(document.querySelector('video')).not.toBeNull();
  expect(screen.getByText('Provider diagnostics')).toBeInTheDocument();
  expect(screen.getByText('Credential scope')).toBeInTheDocument();
  expect(screen.getByText('Provider job id')).toBeInTheDocument();
  expect(screen.getByText('Debug payloads')).toBeInTheDocument();
  expect(screen.getByText('Gateway request snapshot')).toBeInTheDocument();
  expect(screen.getByText('Provider metadata')).toBeInTheDocument();
  expect(screen.getByText(/"upstreamStatus": "completed"/)).toBeInTheDocument();
});

test('VideoGenerationPage omits the aspect ratio when the model inherits it from one image', async () => {
  const user = userEvent.setup();
  getVideoCatalogMock.mockResolvedValueOnce({
    providers: [{
      providerId: 'xai',
      displayName: 'xAI',
      defaultModelId: 'grok-imagine-video-1.5-lite',
      models: [{
        id: 'grok-imagine-video-1.5-lite',
        displayName: 'Grok Imagine Video 1.5 Lite',
        capabilities: {
          supportsVideoReferenceImages: true,
          singleImageInheritsAspectRatio: true,
          maxReferenceImagesPerRequest: 1,
          supportedVideoAspectRatios: [{ value: '16:9', label: '16:9' }],
          videoDefaults: { aspectRatio: '16:9' },
        },
      }],
    }],
  } as never);
  renderWithProviders(<VideoGenerationPage />);
  await screen.findByTestId('video-aspect-ratio-select');
  fireEvent.change(screen.getByTestId('video-reference-url-input'), {
    target: { value: 'https://example.com/source.png' },
  });
  await user.click(screen.getByTestId('video-add-reference-url'));
  expect(screen.queryByTestId('video-aspect-ratio-select')).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'Animate the sketch' } });
  await user.click(screen.getByTestId('video-submit'));
  await waitFor(() => expect(generateVideoMock).toHaveBeenCalledWith(expect.objectContaining({
    providerId: 'xai',
    model: 'grok-imagine-video-1.5-lite',
    aspectRatio: undefined,
    referenceImages: [{ type: 'image_url', url: 'https://example.com/source.png' }],
  })));
});

test('VideoGenerationPage prioritizes favorites and frequent references from the current tenant only', async () => {
  const { items: [first] } = await getImageAssetsMock();
  getImageAssetsMock.mockClear().mockResolvedValueOnce({
    items: [
      first!,
      { ...first!, id: 'frequent', label: 'Frequent reference' },
      { ...first!, id: 'favorite', label: 'Favorite reference' },
      { ...first!, id: 'other-tenant', label: 'Other tenant preference' },
    ],
  });
  window.localStorage.setItem('lab-reference-preferences:v1:["tenant-1","user-1"]', JSON.stringify({
    'asset-upload-catalog-1': { favorite: false, uses: 1 },
    frequent: { favorite: false, uses: 5 },
    favorite: { favorite: true, uses: 0 },
  }));
  window.localStorage.setItem('lab-reference-preferences:v1:["tenant-2","user-1"]', JSON.stringify({
    'other-tenant': { favorite: true, uses: 10 },
  }));
  renderWithProviders(<VideoGenerationPage />);

  await screen.findByText('Suggested references');
  expect(screen.getAllByRole('button', { name: /^Use .+ as a reference$/ }).map(
    (button) => button.textContent,
  )).toEqual(['Favorite reference', 'Frequent reference', 'Storyboard still']);
});

test('VideoGenerationPage filters catalog favorites and suggests an asset after a successful submission', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);
  await user.click(await screen.findByTestId('video-reference-catalog-open'));
  const favorite = await screen.findByRole('button', { name: 'Favorite Storyboard still' });
  await user.click(favorite);
  await user.click(screen.getByRole('checkbox', { name: 'Favorites only' }));
  expect(favorite).toHaveAttribute('aria-pressed', 'true');

  await user.click(screen.getByTestId('video-reference-catalog-use-asset-upload-catalog-1'));
  await user.click(favorite);
  expect(screen.queryByRole('button', { name: 'Favorite Storyboard still' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'Animate this storyboard' } });
  await user.click(screen.getByTestId('video-submit'));
  await waitFor(() => expect(generateVideoMock).toHaveBeenCalledWith(expect.objectContaining({
    referenceImages: [{ type: 'asset', assetId: 'asset-upload-catalog-1' }],
  })));
  await user.click(screen.getByRole('button', { name: 'Remove' }));
  expect(await screen.findByRole('button', { name: 'Use Storyboard still as a reference' })).toBeEnabled();
});

test('VideoGenerationPage lets a removed shared asset reference be selected again', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  await user.click(screen.getByTestId('video-reference-catalog-open'));
  await user.click(
    await screen.findByTestId(
      'video-reference-catalog-use-asset-upload-catalog-1',
    ),
  );

  expect(
    (await screen.findAllByText('Storyboard still')).length,
  ).toBeGreaterThan(0);
  expect(screen.getAllByText('1 / 3 selected').length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Selected' })).toBeDisabled();

  await user.click(screen.getByRole('button', { name: 'Remove' }));

  await waitFor(() => {
    expect(screen.getAllByText('0 / 3 selected').length).toBeGreaterThan(0);
  });
  expect(
    await screen.findByTestId(
      'video-reference-catalog-use-asset-upload-catalog-1',
    ),
  ).toBeEnabled();

  await user.click(
    screen.getByTestId('video-reference-catalog-use-asset-upload-catalog-1'),
  );

  expect(
    (await screen.findAllByText('Storyboard still')).length,
  ).toBeGreaterThan(0);
  expect(screen.getAllByText('1 / 3 selected').length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Selected' })).toBeDisabled();
});

test('VideoGenerationPage polls the active job until a terminal succeeded state is returned', async () => {
  const user = userEvent.setup();
  getVideoJobMock
    .mockResolvedValueOnce({
      id: 'video-job-1',
      requestId: 'request-video-1',
      providerId: 'openrouter',
      model: 'openrouter/kling-v1',
      prompt: 'Animate the still image with subtle camera drift',
      status: 'running' as const,
      createdAt: '2026-05-07T12:00:00.000Z',
      startedAt: '2026-05-07T12:00:02.000Z',
      request: {
        providerId: 'openrouter',
        model: 'openrouter/kling-v1',
        prompt: 'Animate the still image with subtle camera drift',
        durationSeconds: 5,
        aspectRatio: '16:9',
        resolution: '720p',
        size: '1280x720',
        referenceImages: [],
      },
      providerMetadata: {
        id: 'provider-job-1',
        generationId: 'or-generation-running-1',
        pollingUrl: 'https://openrouter.ai/api/v1/videos/provider-job-1',
        credentialScopeUsed: 'user',
        upstreamStatus: 'in_progress',
        usage: {
          cost: 0.25,
        },
      },
      outputs: [],
    })
    .mockResolvedValueOnce({
      id: 'video-job-1',
      requestId: 'request-video-1',
      providerId: 'openrouter',
      model: 'openrouter/kling-v1',
      prompt: 'Animate the still image with subtle camera drift',
      status: 'succeeded' as const,
      createdAt: '2026-05-07T12:00:00.000Z',
      completedAt: '2026-05-07T12:00:10.000Z',
      durationMs: 8000,
      request: {
        providerId: 'openrouter',
        model: 'openrouter/kling-v1',
        prompt: 'Animate the still image with subtle camera drift',
        durationSeconds: 5,
        aspectRatio: '16:9',
        resolution: '720p',
        size: '1280x720',
        referenceImages: [],
      },
      providerMetadata: {
        id: 'provider-job-1',
        generationId: 'or-generation-running-1',
        pollingUrl: 'https://openrouter.ai/api/v1/videos/provider-job-1',
        credentialScopeUsed: 'user',
        upstreamStatus: 'completed',
        usage: {
          cost: 0.29,
        },
      },
      outputs: [
        {
          assetId: 'video-output-1',
          contentUrl: '/api/v1/videos/assets/video-output-1/content',
          mimeType: 'video/mp4',
          width: 1280,
          height: 720,
          durationSeconds: 5,
          byteSize: 2097152,
        },
      ],
    });

  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  fireEvent.change(screen.getByLabelText('Prompt'), {
    target: { value: 'Animate the still image with subtle camera drift' },
  });
  await user.click(screen.getByTestId('video-submit'));

  await waitFor(() => expect(getVideoJobMock).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('Estimated')).toBeInTheDocument();
  expect(
    screen.getByText(
      'Estimate based on 1 previous run for this provider and model.',
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('progressbar', { name: 'Video rendering progress' }),
  ).toBeInTheDocument();
  await new Promise((resolve) => window.setTimeout(resolve, 3200));
  await waitFor(() => expect(getVideoJobMock).toHaveBeenCalledTimes(2));
  expect(await screen.findByText('Generation completed')).toBeInTheDocument();
  expect(screen.getByText('completed')).toBeInTheDocument();
  expect(await screen.findAllByText('Output 1')).not.toHaveLength(0);
}, 12000);

test('VideoGenerationPage cancels a non-terminal job from the results panel', async () => {
  const user = userEvent.setup();
  getVideoJobMock.mockResolvedValueOnce({
    canCancel: true,
    id: 'video-job-1',
    requestId: 'request-video-1',
    providerId: 'openrouter',
    model: 'openrouter/kling-v1',
    prompt: 'Hold on the lantern in the rain',
    status: 'running' as const,
    createdAt: '2026-05-07T12:00:00.000Z',
    startedAt: '2026-05-07T12:00:03.000Z',
    request: {
      providerId: 'openrouter',
      model: 'openrouter/kling-v1',
      prompt: 'Hold on the lantern in the rain',
      durationSeconds: 5,
      aspectRatio: '16:9',
      resolution: '720p',
      size: '1280x720',
      referenceImages: [],
    },
    providerMetadata: {
      id: 'provider-job-1',
      generationId: 'or-generation-running-2',
      pollingUrl: 'https://openrouter.ai/api/v1/videos/provider-job-1',
      credentialScopeUsed: 'user',
      upstreamStatus: 'in_progress',
      usage: {
        cost: 0.22,
      },
    },
    outputs: [],
  });

  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  fireEvent.change(screen.getByLabelText('Prompt'), {
    target: { value: 'Hold on the lantern in the rain' },
  });
  await user.click(screen.getByTestId('video-submit'));
  await waitFor(() => expect(getVideoJobMock).toHaveBeenCalledTimes(1));

  await user.click(await screen.findByRole('button', { name: 'Cancel job' }));

  await waitFor(() =>
    expect(cancelVideoJobMock).toHaveBeenCalledWith('video-job-1'),
  );
  expect(
    (await screen.findAllByText('Generation cancelled')).length,
  ).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Cancel job' })).toBeDisabled();
});

test('VideoGenerationPage retries a history job by repopulating the form and submitting a new request', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  await user.click(await screen.findByRole('button', { name: 'Retry' }));

  await waitFor(() =>
    expect(generateVideoMock).toHaveBeenCalledWith(
      expect.objectContaining({
        providerId: 'openrouter',
        model: 'openrouter/kling-v1',
        prompt: 'History video prompt 1',
        durationSeconds: 5,
        aspectRatio: '16:9',
        resolution: '720p',
        size: '1280x720',
      }),
    ),
  );
  expect(
    await screen.findByDisplayValue('History video prompt 1'),
  ).toBeInTheDocument();
});

test('VideoGenerationPage confirms deletion from history and from the results panel', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);

  await screen.findByRole('heading', { name: 'Video Generation Lab' });
  await user.click(await screen.findByRole('button', { name: /^Delete$/ }));
  const historyDialog = await screen.findByRole('dialog', { name: 'Delete this video generation?' });
  await user.click(within(historyDialog).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(historyDialog).not.toBeInTheDocument());
  expect(deleteVideoJobMock).not.toHaveBeenCalled();

  await user.click(
    await screen.findByRole('button', { name: 'Load in results' }),
  );
  await user.click(await screen.findByRole('button', { name: 'Delete job' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete this video generation?' });
  expect(within(dialog).getByText(/cannot be recovered/)).toBeInTheDocument();
  expect(deleteVideoJobMock).not.toHaveBeenCalled();
  await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

  await waitFor(() =>
    expect(deleteVideoJobMock).toHaveBeenCalledWith('history-video-job-1'),
  );
  expect(await screen.findByText('No video job yet')).toBeInTheDocument();
});

test('VideoGenerationPage model selector supports catalog search', async () => {
  const user = userEvent.setup();
  renderWithProviders(<VideoGenerationPage />);

  const modelSelect = await screen.findByTestId('video-model-select');
  await user.click(modelSelect);
  await user.clear(modelSelect);
  await user.type(modelSelect, 'model-that-does-not-exist');

  expect(await screen.findByText('No models found')).toBeInTheDocument();
});

test.each([
  ['grok-imagine-video-1.5', '1080p', 8, 15],
  ['grok-imagine-video', '720p', 15, 10],
] as const)('Video Lab blocks stale multi-image choices for %s', async (id, resolution, durationSeconds, maxDurationSeconds) => {
  const user = userEvent.setup();
  getVideoCatalogMock.mockResolvedValueOnce({
    providers: [{ providerId: 'xai', displayName: 'xAI', defaultModelId: id,
      models: [{ id, displayName: id, capabilities: {
        supportsVideoReferenceImages: true, maxReferenceImagesPerRequest: 7,
        supportedVideoDurations: [8, 15].map(value => ({ value, label: String(value) })),
        supportedVideoResolutions: ['720p', '1080p'].map(value => ({ value, label: value })),
        multiImageLimits: { resolutions: ['720p'], maxDurationSeconds },
        videoDefaults: { resolution, durationSeconds },
      } }],
    }],
  } as never);
  renderWithProviders(<VideoGenerationPage />);
  await screen.findByTestId('video-resolution-select');
  fireEvent.change(screen.getByLabelText('Prompt'), { target: { value: 'Animate' } });
  for (const name of ['first', 'second']) {
    fireEvent.change(screen.getByTestId('video-reference-url-input'), {
      target: { value: 'https://example.com/' + name + '.png' },
    });
    await user.click(screen.getByTestId('video-add-reference-url'));
  }
  expect(screen.getByTestId('video-submit')).toBeDisabled();
  expect(generateVideoMock).not.toHaveBeenCalled();
  const choice = resolution === '1080p' ? 'resolution' : 'duration';
  await user.click(screen.getByTestId('video-' + choice + '-select'));
  expect(screen.queryByRole('option', { name: choice === 'resolution' ? '1080p' : '15' })).toBeNull();
  await user.keyboard('{ArrowDown}{Enter}');
  expect(screen.getByTestId('video-' + choice + '-select')).toHaveValue(choice === 'resolution' ? '720p' : '8');
  expect(screen.getByTestId('video-submit')).toBeEnabled();
});
