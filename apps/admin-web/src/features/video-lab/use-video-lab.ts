import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  normalizeVideoGenerationMode,
  validateVideoRequestAgainstFamily,
} from '@lxp/model-family-capabilities';

import { adminApiUrl, gatewayApiClient } from '../../lib/api-client';
import { getLocalizedErrorMessage } from '../../i18n/errors';
import { removeReferenceMentions } from '../../lib/reference-mentions';
import { useReferencePreferences } from '../../lib/use-reference-preferences';
import type {
  GatewayImageAssetSummary,
  GatewayVideoGenerationJob,
  GatewayVideoRetryRequest,
  GatewayVideoReference,
  VideoModelSummary,
} from '../../lib/api-client.types';
import { createClientId } from '../../lib/id';
import type { VideoReferenceDraft } from './types';

const DEFAULT_HISTORY_PAGE = 1;
export const VIDEO_LAB_DRAFT_STORAGE_KEY = 'video-lab-draft';

type VideoLabDraft = {
  providerId?: string;
  modelId?: string;
  prompt?: string;
  durationSeconds?: string;
  aspectRatio?: string;
  resolution?: string;
  size?: string;
  generateAudio?: boolean;
  referenceUrl?: string;
  references?: VideoReferenceDraft[];
  activeJobId?: string;
};

function videoChoices(capabilities: VideoModelSummary['capabilities'], count: number) {
  const limits = count > 1 ? capabilities?.multiImageLimits : undefined;
  const durations = capabilities?.supportedVideoDurations?.filter(
    (option) => !limits || option.value <= limits.maxDurationSeconds,
  );
  const resolutions = capabilities?.supportedVideoResolutions?.filter(
    (option) => !limits || limits.resolutions.includes(option.value),
  );
  return {
    durations,
    resolutions,
    invalid: (request: GatewayVideoRetryRequest) => Boolean(
      (count > (capabilities?.maxReferenceImagesPerRequest ?? Infinity)) ||
      (request.durationSeconds !== undefined && durations?.length &&
        !durations.some((option) => option.value === request.durationSeconds)) ||
      (request.resolution && resolutions?.length &&
        !resolutions.some((option) => option.value === request.resolution)) ||
      (request.aspectRatio && count === 1 && capabilities?.singleImageInheritsAspectRatio &&
        !request.frameImages?.length && !request.providerOptions)
    ),
  };
}

class VideoLabValidationError extends Error {
  constructor(readonly translationKey: string) {
    super(translationKey);
  }
}

export function useVideoLab() {
  const { t } = useTranslation('video');
  const queryClient = useQueryClient();
  const referencePreferences = useReferencePreferences();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const storedDraftRef = useRef<VideoLabDraft>(readStoredVideoLabDraft());
  const [providerId, setProviderId] = useState(
    () => storedDraftRef.current.providerId ?? '',
  );
  const [modelId, setModelId] = useState(
    () => storedDraftRef.current.modelId ?? '',
  );
  const [prompt, setPrompt] = useState(
    () => storedDraftRef.current.prompt ?? '',
  );
  const [durationSeconds, setDurationSeconds] = useState(
    () => storedDraftRef.current.durationSeconds ?? '',
  );
  const [aspectRatio, setAspectRatio] = useState(
    () => storedDraftRef.current.aspectRatio ?? '',
  );
  const [resolution, setResolution] = useState(
    () => storedDraftRef.current.resolution ?? '',
  );
  const [size, setSize] = useState(() => storedDraftRef.current.size ?? '');
  const [generateAudio, setGenerateAudio] = useState(
    () => storedDraftRef.current.generateAudio ?? false,
  );
  const [referenceUrl, setReferenceUrl] = useState(
    () => storedDraftRef.current.referenceUrl ?? '',
  );
  const [references, setReferences] = useState<VideoReferenceDraft[]>(
    () => storedDraftRef.current.references ?? [],
  );
  const [requestError, setRequestError] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(DEFAULT_HISTORY_PAGE);
  const [activeJobId, setActiveJobId] = useState<string | null>(
    () => storedDraftRef.current.activeJobId ?? null,
  );
  const [submittedJob, setSubmittedJob] =
    useState<GatewayVideoGenerationJob | null>(null);
  const [renderNowMs, setRenderNowMs] = useState(() => Date.now());

  const catalogQuery = useQuery({
    queryKey: ['video-catalog'],
    queryFn: () => gatewayApiClient.getVideoCatalog(),
  });
  const catalogInitialized = catalogQuery.status !== 'pending';
  const historyQuery = useQuery({
    queryKey: ['video-history', historyPage],
    queryFn: () => gatewayApiClient.getVideoHistory(historyPage),
    enabled: catalogInitialized,
    refetchInterval: (query) => {
      const history = query.state.data;
      if (!history?.items?.some((job) => !isTerminalStatus(job.status))) {
        return false;
      }

      return 5000;
    },
  });
  const assetsQuery = useQuery({
    queryKey: ['image-assets', referencePreferences.scope],
    queryFn: () => gatewayApiClient.getImageAssets(),
    enabled: catalogInitialized && referencePreferences.scope !== null,
  });
  const activeJobQuery = useQuery({
    queryKey: ['video-job', activeJobId],
    queryFn: () => gatewayApiClient.getVideoJob(activeJobId!),
    enabled: Boolean(activeJobId),
    retry: false,
    refetchInterval: (query) => {
      if (query.state.error) {
        return false;
      }

      const job = query.state.data as GatewayVideoGenerationJob | undefined;
      if (!job) {
        return 3000;
      }

      return isTerminalStatus(job.status) ? false : 3000;
    },
  });

  const providers = catalogQuery.data?.providers ?? [];
  const selectedProvider = providers.find(
    (provider) => provider.providerId === providerId,
  );
  const models: VideoModelSummary[] = (selectedProvider?.models ?? [])
    .slice()
    .sort((left, right) =>
      (left.displayName || left.id).localeCompare(
        right.displayName || right.id,
      ),
    );
  const selectedModel = models.find((model) => model.id === modelId);
  const capabilities = selectedModel?.capabilities;
  const family = selectedModel?.family ?? capabilities?.family;
  const maxReferenceImages = Math.max(
    1,
    capabilities?.maxReferenceImagesPerRequest ?? 1,
  );
  const supportsReferenceImages =
    capabilities?.supportsVideoReferenceImages !== false;
  const supportsAudioGeneration =
    capabilities?.supportsVideoAudioGeneration === true;
  const sourceAspectRatio =
    capabilities?.singleImageInheritsAspectRatio === true && references.length === 1;
  const choices = videoChoices(capabilities, references.length);
  const currentMode = normalizeVideoGenerationMode({
    referenceImages: references.map<GatewayVideoReference>((reference) =>
      reference.kind === 'asset'
        ? {
            type: 'asset',
            assetId: reference.assetId,
          }
        : {
            type: 'image_url',
            url: reference.url,
          },
    ),
    frameImages: [],
  });
  const familyValidation = validateVideoRequestAgainstFamily(
    {
      model: modelId || undefined,
      prompt,
      durationSeconds: parseNumericValue(durationSeconds),
      aspectRatio: sourceAspectRatio ? undefined : aspectRatio || undefined,
      resolution: resolution || undefined,
      size: size || undefined,
      generateAudio: supportsAudioGeneration ? generateAudio : undefined,
      providerOptions: undefined,
      referenceImages: references.map<GatewayVideoReference>((reference) =>
        reference.kind === 'asset'
          ? {
              type: 'asset',
              assetId: reference.assetId,
            }
          : {
              type: 'image_url',
              url: reference.url,
            },
      ),
      frameImages: [],
    },
    family,
  );
  const activeJob = resolveActiveJob(submittedJob, activeJobQuery.data);
  const renderStats = resolveVideoRenderStats(
    historyQuery.data?.items ?? [],
    activeJob?.providerId ?? providerId,
    activeJob?.model ?? modelId,
  );
  const activeRenderStartedAtMs = resolveActiveRenderStartedAtMs(activeJob);
  const currentRenderElapsedMs =
    activeRenderStartedAtMs === null
      ? 0
      : Math.max(0, renderNowMs - activeRenderStartedAtMs);
  const currentRenderProgressPercent =
    activeRenderStartedAtMs === null || !renderStats.estimatedDurationMs
      ? null
      : Math.min(
          99,
          Math.max(
            0,
            (currentRenderElapsedMs / renderStats.estimatedDurationMs) * 100,
          ),
        );

  function buildRequestFromForm(): GatewayVideoRetryRequest {
    return {
      providerId: providerId as GatewayVideoRetryRequest['providerId'],
      model: modelId,
      prompt: prompt.trim(),
      durationSeconds: parseNumericValue(durationSeconds),
      aspectRatio: sourceAspectRatio ? undefined : aspectRatio || undefined,
      resolution: resolution || undefined,
      size: size || undefined,
      generateAudio: supportsAudioGeneration ? generateAudio : undefined,
      referenceImages: references.map((reference) =>
        reference.kind === 'asset'
          ? {
              type: 'asset' as const,
              assetId: reference.assetId,
            }
          : {
              type: 'image_url' as const,
              url: reference.url,
            },
      ),
    };
  }

  useEffect(() => {
    if (providerId || !providers.length) {
      return;
    }

    setProviderId(providers[0]?.providerId ?? '');
  }, [providerId, providers]);

  useEffect(() => {
    if (!selectedProvider) {
      return;
    }

    if (
      modelId &&
      selectedProvider.models.some((model) => model.id === modelId)
    ) {
      return;
    }

    setModelId(
      selectedProvider.defaultModelId ?? selectedProvider.models[0]?.id ?? '',
    );
  }, [modelId, selectedProvider]);

  useEffect(() => {
    const defaults = capabilities?.videoDefaults;
    if (!defaults) {
      return;
    }

    setDurationSeconds(
      defaults.durationSeconds ? String(defaults.durationSeconds) : '',
    );
    setAspectRatio(defaults.aspectRatio ?? '');
    setResolution(defaults.resolution ?? '');
    setSize(defaults.size ?? '');
    setGenerateAudio(defaults.generateAudio ?? false);
  }, [capabilities?.videoDefaults]);

  useEffect(() => {
    writeStoredVideoLabDraft({
      providerId,
      modelId,
      prompt,
      durationSeconds,
      aspectRatio,
      resolution,
      size,
      generateAudio,
      referenceUrl,
      references,
      activeJobId: activeJobId ?? undefined,
    });
  }, [
    providerId,
    modelId,
    prompt,
    durationSeconds,
    aspectRatio,
    resolution,
    size,
    generateAudio,
    referenceUrl,
    references,
    activeJobId,
  ]);

  useEffect(() => {
    if (!activeJobId || activeJobQuery.data?.id !== activeJobId) {
      return;
    }

    setSubmittedJob(activeJobQuery.data);
    if (isTerminalStatus(activeJobQuery.data.status)) {
      void queryClient.invalidateQueries({ queryKey: ['video-history'] });
    }
  }, [activeJobId, activeJobQuery.data, queryClient]);

  useEffect(() => {
    if (!activeJob || isTerminalStatus(activeJob.status)) {
      return;
    }

    setRenderNowMs(Date.now());
    const intervalId = window.setInterval(() => {
      setRenderNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [activeJob]);

  const generateMutation = useMutation({
    mutationFn: async (requestOverride?: GatewayVideoRetryRequest) => {
      const request =
        sanitizeRetryRequest(requestOverride) ?? buildRequestFromForm();

      if (!request.prompt.trim()) {
        throw new VideoLabValidationError(
          'videoRequestForm.errors.promptRequired',
        );
      }

      if (!request.model?.trim()) {
        throw new VideoLabValidationError(
          'videoRequestForm.errors.modelRequired',
        );
      }

      const retryProviderId =
        request.providerId ??
        (providerId as GatewayVideoRetryRequest['providerId']);
      const retryProvider = providers.find(
        (provider) => provider.providerId === retryProviderId,
      );
      const retryModel = retryProvider?.models.find(
        (model) => model.id === request.model,
      );
      if (!retryModel) {
        throw new VideoLabValidationError(
          'videoRequestForm.errors.modelRequired',
        );
      }
      const retryCapabilities = retryModel?.capabilities;
      const retrySupportsReferenceImages =
        retryCapabilities?.supportsVideoReferenceImages !== false;
      const retrySupportsAudioGeneration =
        retryCapabilities?.supportsVideoAudioGeneration === true;
      const retryFamily = retryModel?.family ?? retryCapabilities?.family;
      const retryFamilyValidation = validateVideoRequestAgainstFamily(
        request,
        retryFamily,
      );

      if (
        (request.referenceImages?.length ?? 0) > 0 &&
        !retrySupportsReferenceImages
      ) {
        throw new VideoLabValidationError(
          'videoRequestForm.errors.referenceImagesUnsupported',
        );
      }

      if (videoChoices(retryCapabilities, request.referenceImages?.length ?? 0).invalid(request)) {
        throw new VideoLabValidationError('videoRequestForm.errors.invalidOptions');
      }

      if (retryFamily && !retryFamilyValidation.ok) {
        throw new VideoLabValidationError(
          'videoRequestForm.errors.modelFamilyUnsupported',
        );
      }

      const job = await gatewayApiClient.generateVideo({
        ...request,
        providerId: retryProviderId,
        model: request.model,
        idempotencyKey: createClientId(),
        prompt: request.prompt.trim(),
        generateAudio: retrySupportsAudioGeneration
          ? request.generateAudio
          : undefined,
      });
      if (job.status !== 'failed' && job.status !== 'cancelled') {
        referencePreferences.recordUse([
          ...(request.referenceImages ?? []),
          ...(request.frameImages ?? []).map((frame) => frame.image),
        ]);
      }
      return job;
    },
    onMutate: () => {
      setRequestError(null);
      setSubmittedJob(null);
      setActiveJobId(null);
    },
    onSuccess: (job) => {
      setRequestError(null);
      setSubmittedJob(job);
      setActiveJobId(job.id);
      void queryClient.invalidateQueries({ queryKey: ['video-history'] });
    },
    onError: (error) => {
      setRequestError(
        error instanceof VideoLabValidationError
          ? t(error.translationKey)
          : getLocalizedErrorMessage(error),
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (jobId: string) => gatewayApiClient.cancelVideoJob(jobId),
    onSuccess: (job) => {
      setSubmittedJob(job);
      void queryClient.invalidateQueries({ queryKey: ['video-history'] });
    },
    onError: (error) => {
      setRequestError(getLocalizedErrorMessage(error));
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (payload: { dataUrl: string; label?: string }) =>
      gatewayApiClient.uploadImageAsset(payload),
  });

  const saveAssetMutation = useMutation({
    mutationFn: ({ assetId, saved }: { assetId: string; saved: boolean }) =>
      gatewayApiClient.setVideoAssetSaved(assetId, saved),
    onSuccess: (response) => {
      setRequestError(null);
      setSubmittedJob((current) => {
        if (!current) {
          return current;
        }

        return {
          ...current,
          outputs: current.outputs.map((output) =>
            output.assetId === response.asset.assetId
              ? { ...output, ...response.asset }
              : output,
          ),
        };
      });
      void queryClient.invalidateQueries({
        queryKey: ['video-job', activeJobId],
      });
      void queryClient.invalidateQueries({ queryKey: ['video-history'] });
    },
    onError: (error) => {
      setRequestError(getLocalizedErrorMessage(error));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (jobId: string) => gatewayApiClient.deleteVideoJob(jobId),
    onSuccess: async (_result, jobId) => {
      setRequestError(null);
      setSubmittedJob((current) => (current?.id === jobId ? null : current));
      setActiveJobId((current) => (current === jobId ? null : current));
      void queryClient.invalidateQueries({ queryKey: ['video-job', jobId] });
      await queryClient.invalidateQueries({ queryKey: ['video-history'] });
      const refreshed = queryClient.getQueryData<typeof historyQuery.data>([
        'video-history', historyPage,
      ]);
      if (refreshed && refreshed.totalPages < historyPage) {
        setHistoryPage((current) => current === historyPage ? refreshed.totalPages : current);
      }
    },
  });

  async function handleFileSelection(fileList: FileList | null) {
    if (!fileList?.length) {
      return;
    }

    try {
      const nextReferences: VideoReferenceDraft[] = [];
      for (const file of Array.from(fileList)) {
        const dataUrl = await readFileAsDataUrl(file);
        const uploadedReference = await addUploadedReferenceAsset({
          dataUrl,
          label: file.name,
          appendToReferences: false,
        });
        nextReferences.push(uploadedReference);
      }

      setRequestError(null);
      setReferences((current) =>
        [...current, ...nextReferences].slice(0, maxReferenceImages),
      );
    } catch (error) {
      setRequestError(getLocalizedErrorMessage(error));
    }
  }

  async function addUploadedReferenceAsset(input: {
    dataUrl: string;
    label?: string;
    appendToReferences?: boolean;
  }) {
    const uploaded = await uploadMutation.mutateAsync({
      dataUrl: input.dataUrl,
      label: input.label,
    });
    const uploadedReference = mapAssetReference(uploaded.asset);

    setRequestError(null);
    if (input.appendToReferences !== false) {
      setReferences((current) =>
        [...current, uploadedReference].slice(0, maxReferenceImages),
      );
    }
    void queryClient.invalidateQueries({ queryKey: ['image-assets'] });

    return uploadedReference;
  }

  async function addReferenceUrl() {
    const trimmedUrl = referenceUrl.trim();
    if (!trimmedUrl) {
      return;
    }

    try {
      if (isImageDataUrl(trimmedUrl)) {
        await addUploadedReferenceAsset({
          dataUrl: trimmedUrl,
          label: 'Pasted reference image',
        });
      } else {
        setRequestError(null);
        setReferences((current) =>
          [
            ...current,
            {
              id: createClientId(),
              kind: 'image_url' as const,
              url: trimmedUrl,
              label: trimmedUrl,
              previewUrl: trimmedUrl,
            },
          ].slice(0, maxReferenceImages),
        );
      }

      setReferenceUrl('');
    } catch (error) {
      setRequestError(getLocalizedErrorMessage(error));
    }
  }

  function addReferenceAsset(asset: GatewayImageAssetSummary) {
    setRequestError(null);
    setReferences((current) => {
      if (
        current.some(
          (reference) =>
            reference.kind === 'asset' && reference.assetId === asset.id,
        )
      ) {
        return current;
      }

      return [...current, mapAssetReference(asset)].slice(
        0,
        maxReferenceImages,
      );
    });
  }

  function removeReference(referenceId: string) {
    setRequestError(null);
    const index = references.findIndex((reference) => reference.id === referenceId);
    if (index < 0) return;
    setPrompt((current) => removeReferenceMentions(current, [index + 1]));
    setReferences((current) =>
      current.filter((reference) => reference.id !== referenceId),
    );
  }

  function selectHistoryJob(job: GatewayVideoGenerationJob) {
    setSubmittedJob(job);
    setActiveJobId(job.id);
  }

  function applyRetryRequestToForm(
    request: GatewayVideoRetryRequest | undefined,
  ) {
    if (!request) {
      return;
    }

    setRequestError(null);
    setProviderId(request.providerId ?? '');
    setModelId(request.model ?? '');
    setPrompt(request.prompt ?? '');
    setDurationSeconds(
      typeof request.durationSeconds === 'number'
        ? String(request.durationSeconds)
        : '',
    );
    setAspectRatio(request.aspectRatio ?? '');
    setResolution(request.resolution ?? '');
    setSize(request.size ?? '');
    setGenerateAudio(request.generateAudio ?? false);
    setReferenceUrl('');
    setReferences(
      mapRetryReferences(
        request.referenceImages,
        assetsQuery.data?.items ?? [],
      ),
    );
  }

  async function retryJob(job: GatewayVideoGenerationJob) {
    const retryRequest = sanitizeRetryRequest(job.request);
    if (!retryRequest) {
      setRequestError(
        'This job cannot be retried because its request snapshot is unavailable.',
      );
      return;
    }

    applyRetryRequestToForm(retryRequest);
    await generateMutation.mutateAsync(retryRequest);
  }

  const mediaUrl = (value: string | undefined) =>
    value ? resolveGatewayMediaUrl(value) : undefined;

  return {
    fileInputRef,
    providers,
    models,
    selectedProvider,
    selectedModel,
    capabilities: {
      ...capabilities,
      supportedVideoResolutions: choices.resolutions,
      supportedVideoDurations: choices.durations,
    },
    family,
    currentMode,
    familyValidation,
    invalidOptions: choices.invalid(buildRequestFromForm()),
    providerId,
    setProviderId,
    modelId,
    setModelId,
    prompt,
    setPrompt,
    durationSeconds,
    setDurationSeconds,
    aspectRatio,
    setAspectRatio,
    resolution,
    setResolution,
    size,
    setSize,
    generateAudio,
    setGenerateAudio,
    referenceUrl,
    setReferenceUrl,
    references,
    setReferences,
    requestError,
    historyPage,
    setHistoryPage,
    activeJobId,
    activeJob,
    referenceAssets: assetsQuery.data?.items ?? [],
    referencePreferences,
    catalogQuery,
    historyQuery,
    assetsQuery,
    activeJobQuery,
    generateMutation,
    cancelMutation,
    deleteMutation,
    saveAssetMutation,
    uploadMutation,
    supportsReferenceImages,
    supportsAudioGeneration,
    maxReferenceImages,
    handleFileSelection,
    addReferenceUrl,
    addReferenceAsset,
    removeReference,
    selectHistoryJob,
    applyRetryRequestToForm,
    retryJob,
    mediaUrl,
    currentRenderElapsedMs,
    currentRenderProgressPercent,
    estimatedRenderDurationMs: renderStats.estimatedDurationMs,
    estimatedRenderSampleSize: renderStats.sampleSize,
  };
}

function resolveVideoRenderStats(
  historyItems: Array<{
    providerId: string;
    model: string;
    durationMs?: number;
    status: GatewayVideoGenerationJob['status'];
  }>,
  providerId: string,
  modelId: string,
) {
  const durations = historyItems
    .filter(
      (item) =>
        item.providerId === providerId &&
        item.model === modelId &&
        item.status === 'succeeded' &&
        typeof item.durationMs === 'number' &&
        item.durationMs > 0,
    )
    .map((item) => item.durationMs as number)
    .slice(0, 5);

  if (!durations.length) {
    return {
      estimatedDurationMs: null,
      sampleSize: 0,
    };
  }

  const sortedDurations = durations.slice().sort((left, right) => left - right);
  const middleIndex = Math.floor(sortedDurations.length / 2);
  const estimatedDurationMs =
    sortedDurations.length % 2 === 1
      ? sortedDurations[middleIndex]
      : Math.round(
          (sortedDurations[middleIndex - 1] + sortedDurations[middleIndex]) / 2,
        );

  return {
    estimatedDurationMs,
    sampleSize: durations.length,
  };
}

function resolveActiveRenderStartedAtMs(job: GatewayVideoGenerationJob | null) {
  if (!job || isTerminalStatus(job.status)) {
    return null;
  }

  const timestamp = job.startedAt ?? job.createdAt;
  const parsed = Date.parse(timestamp);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseNumericValue(value: string) {
  const parsedValue = Number.parseInt(value, 10);
  return Number.isFinite(parsedValue) ? parsedValue : undefined;
}

function mapAssetReference(
  asset: GatewayImageAssetSummary,
): VideoReferenceDraft {
  return {
    id: createClientId(),
    kind: 'asset',
    assetId: asset.id,
    label: asset.label ?? 'Gateway image asset',
    previewUrl: resolveGatewayMediaUrl(asset.contentUrl),
    sourceType: asset.sourceType,
  };
}

function mapRetryReferences(
  references: GatewayVideoRetryRequest['referenceImages'],
  assets: GatewayImageAssetSummary[],
): VideoReferenceDraft[] {
  return (references ?? []).map((reference) =>
    reference.type === 'asset'
      ? mapRetryAssetReference(reference.assetId, assets)
      : {
          id: createClientId(),
          kind: 'image_url',
          url: reference.url,
          label: reference.url,
          previewUrl: reference.url,
        },
  );
}

function mapRetryAssetReference(
  assetId: string,
  assets: GatewayImageAssetSummary[],
): VideoReferenceDraft {
  const asset = assets.find((candidate) => candidate.id === assetId);
  if (asset) {
    return mapAssetReference(asset);
  }

  return {
    id: createClientId(),
    kind: 'asset',
    assetId,
    label: `Gateway image asset ${assetId}`,
    previewUrl: '',
    sourceType: 'generated',
  };
}

function sanitizeRetryRequest(
  request: GatewayVideoRetryRequest | undefined,
): GatewayVideoRetryRequest | undefined {
  if (!request?.prompt?.trim()) {
    return undefined;
  }

  return {
    providerId: request.providerId,
    model: request.model,
    prompt: request.prompt,
    durationSeconds: request.durationSeconds,
    aspectRatio: request.aspectRatio,
    resolution: request.resolution,
    size: request.size,
    generateAudio: request.generateAudio,
    seed: request.seed,
    frameImages: request.frameImages,
    referenceImages: request.referenceImages,
    providerOptions: request.providerOptions,
  };
}

function isImageDataUrl(value: string) {
  return /^data:image\/(?:png|jpe?g);base64,/i.test(value);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error(`Unable to read ${file.name} as a data URL.`));
        return;
      }

      resolve(reader.result);
    };
    reader.onerror = () =>
      reject(reader.error ?? new Error(`Unable to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function resolveGatewayMediaUrl(value: string) {
  if (
    value.startsWith('http://') ||
    value.startsWith('https://') ||
    value.startsWith('data:')
  ) {
    return value;
  }

  return `${adminApiUrl}${value}`;
}

function isTerminalStatus(status: GatewayVideoGenerationJob['status']) {
  return (
    status === 'succeeded' || status === 'failed' || status === 'cancelled'
  );
}

function resolveActiveJob(
  submittedJob: GatewayVideoGenerationJob | null,
  polledJob: GatewayVideoGenerationJob | undefined,
) {
  if (!submittedJob) {
    return polledJob ?? null;
  }

  if (!polledJob || polledJob.id !== submittedJob.id) {
    return submittedJob;
  }

  if (
    isTerminalStatus(submittedJob.status) &&
    !isTerminalStatus(polledJob.status)
  ) {
    return submittedJob;
  }

  return polledJob;
}

function readStoredVideoLabDraft(): VideoLabDraft {
  if (typeof window === 'undefined') {
    return {};
  }

  try {
    const rawDraft = window.localStorage.getItem(VIDEO_LAB_DRAFT_STORAGE_KEY);
    if (!rawDraft) {
      return {};
    }

    const parsedDraft = JSON.parse(rawDraft);
    if (!parsedDraft || typeof parsedDraft !== 'object') {
      return {};
    }

    return parsedDraft as VideoLabDraft;
  } catch {
    return {};
  }
}

function writeStoredVideoLabDraft(draft: VideoLabDraft) {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(
      VIDEO_LAB_DRAFT_STORAGE_KEY,
      JSON.stringify(draft),
    );
  } catch {
    // Ignore storage failures so the lab remains usable in restricted browsers.
  }
}
