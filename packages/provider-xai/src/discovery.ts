import {
  DiscoveryHttpError,
  fetchDiscoveryPage,
  type ProviderModel,
} from '@lxp/provider-sdk';
import { getXAiImageModelDescriptor } from './image/catalog.js';
import {
  getXAiVideoModelDescriptor,
  XAI_VIDEO_LEGACY,
} from './video/catalog.js';

const categories = [
  'models',
  'language-models',
  'image-generation-models',
  'video-generation-models',
] as const;

type NativeModel = {
  id: string;
  aliases?: string[];
  version?: string;
  input_modalities?: string[];
  output_modalities?: string[];
};

export async function discoverXAiModels(baseUrl: string, headers: HeadersInit) {
  const listings = await Promise.allSettled(
    categories.map(async (category) => {
      const payload = (await fetchDiscoveryPage(
        `${baseUrl}/${category}`,
        headers,
      )) as {
        data?: NativeModel[];
        models?: NativeModel[];
      };
      const entries = category === 'models' ? payload.data : payload.models;
      if (
        !Array.isArray(entries) ||
        entries.some((entry) => typeof entry?.id !== 'string' || !entry.id.trim() ||
          [entry.aliases, entry.input_modalities, entry.output_modalities].some((values) =>
            values !== undefined && (!Array.isArray(values) ||
              values.some((value) => typeof value !== 'string' || !value.trim()))))
      ) {
        throw new Error('Invalid xAI model listing.');
      }
      return entries;
    }),
  );
  for (const result of listings) {
    if (
      result.status === 'rejected' &&
      result.reason instanceof DiscoveryHttpError &&
      (result.reason.status === 401 || result.reason.status === 403)
    ) {
      throw result.reason;
    }
  }
  const results = listings.map((result) => {
    if (result.status === 'rejected') throw result.reason;
    return result.value;
  });
  const refreshedAt = new Date().toISOString();
  const models = new Map<string, ProviderModel>();
  const aliases = new Set<string>();
  for (const [index, entries] of results.entries()) {
    const source = categories[index]!;
    for (const entry of entries) {
      const previous = models.get(entry.id);
      const enrichment =
        source === 'video-generation-models'
          ? getXAiVideoModelDescriptor(entry.id)
          : source === 'image-generation-models'
            ? getXAiImageModelDescriptor(entry.id)
            : undefined;
      const modelAliases = [
        ...new Set([
          ...(previous?.discovery?.aliases ?? []),
          ...(entry.aliases ?? []),
        ]),
      ];
      const operations: NonNullable<
        ProviderModel['discovery']
      >['supportedOperations'] =
        source === 'language-models'
          ? ['chat']
          : source === 'image-generation-models'
            ? ['image-generation']
            : source === 'video-generation-models'
              ? ['video-generation']
              : undefined;
      if (source === 'image-generation-models' && enrichment)
        operations?.push('image-edit');
      if (
        source === 'video-generation-models' &&
        entry.id === XAI_VIDEO_LEGACY
      ) {
        operations?.push('video-edit', 'video-extension');
      }
      for (const alias of modelAliases) aliases.add(alias);
      models.set(entry.id, {
        id: entry.id,
        displayName:
          enrichment?.displayName ?? previous?.displayName ?? entry.id,
        capabilities:
          enrichment?.capabilities ??
          previous?.capabilities ??
          (source === 'language-models'
            ? { supportsStreaming: true }
            : undefined),
        discovery: {
          source,
          refreshedAt,
          stale: false,
          availability: 'catalog-visible',
          supportedOperations: operations,
          executableOperations:
            source === 'language-models' || enrichment ? operations : [],
          aliases: modelAliases,
          version: entry.version ?? previous?.discovery?.version,
          inputModalities:
            entry.input_modalities ?? previous?.discovery?.inputModalities,
          outputModalities:
            entry.output_modalities ?? previous?.discovery?.outputModalities,
          apiMethods:
            source === 'language-models'
              ? ['chat/completions']
              : source === 'image-generation-models'
                ? ['images/generations']
                : source === 'video-generation-models'
                  ? ['videos/generations']
                  : undefined,
        },
      });
    }
  }
  return [...models.values()].filter(
    (model) => model.discovery?.source !== 'models' || !aliases.has(model.id),
  );
}
