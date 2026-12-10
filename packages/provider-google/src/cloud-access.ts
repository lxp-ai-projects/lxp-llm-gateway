import {
  ProviderHttpError,
  type ProviderExecutionContext,
} from '@lxp/provider-sdk';

export const NANO_BANANA_3 = 'gemini-nano-banana-3';
export const GOOGLE_CLOUD_ORIGIN = 'https://aiplatform.googleapis.com';

export function resolveGoogleCloudAccess(context: ProviderExecutionContext) {
  const { baseUrl, apiKey } = context.providerAccess;
  if (!baseUrl) return undefined;
  const hostname = new URL(baseUrl).hostname;
  if (
    hostname !== 'aiplatform.googleapis.com' &&
    !hostname.endsWith('-aiplatform.googleapis.com')
  )
    return undefined;
  if (context.metadata?.credentialScopeUsed === 'platform') {
    throw new ProviderHttpError(
      'Google Cloud requires an explicitly configured user or tenant OAuth credential.',
      400,
    );
  }

  const project =
    /^https:\/\/aiplatform\.googleapis\.com\/v1\/projects\/([a-z0-9-]+)\/locations\/global\/?$/.exec(
      baseUrl,
    )?.[1];
  if (!project || !apiKey || !/^[a-z0-9._~+/=-]+$/i.test(apiKey)) {
    throw new ProviderHttpError(
      'Google Cloud requires a global project endpoint and an OAuth access token.',
      400,
    );
  }
  return {
    project,
    baseUrl: `${GOOGLE_CLOUD_ORIGIN}/v1/projects/${project}/locations/global`,
    headers: { authorization: `Bearer ${apiKey}` },
    storagePrefixes: context.providerAccess.googleCloudStoragePrefixes ?? [],
  };
}
