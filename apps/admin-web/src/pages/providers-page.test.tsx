import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';

import { renderWithProviders } from '../test/test-utils';
import { ProvidersPage } from './providers-page';

const {
  createOwnProviderCredentialMock,
  deleteOwnProviderCredentialMock,
  getImageCatalogMock,
  getVideoCatalogMock,
  getModelsMock,
  getGatewayModelsMock,
  getOwnProviderCredentialsMock,
  getOwnProviderSettingsMock,
  useSessionMock,
  runtimeConfigData,
  updateOwnProviderCredentialMock,
  updateOwnProviderSettingsMock,
} = vi.hoisted(() => ({
  runtimeConfigData: {
    registrationEnabled: true,
    forgotPasswordEnabled: true,
    gatewayOnline: true,
    supportedProviders: [{ providerId: 'nanogpt', displayName: 'NanoGPT' }],
  },
  createOwnProviderCredentialMock: vi.fn(async () => ({
    id: 'credential-2',
    userUuid: 'user-1',
    providerId: 'nanogpt',
    providerDisplayName: 'NanoGPT',
    label: 'primary',
    scope: 'user',
    maskedHint: '***oken',
    isActive: true,
    createdAt: '2026-04-17T00:00:00.000Z',
    updatedAt: '2026-04-17T00:00:00.000Z',
    lastUsedAt: null,
  })),
  deleteOwnProviderCredentialMock: vi.fn(async () => ({
    deleted: true,
  })),
  getImageCatalogMock: vi.fn(async () => ({
    providers: [
      {
        providerId: 'nanogpt',
        displayName: 'NanoGPT',
        defaultModelId: 'mistral-medium',
        models: [
          { id: 'mistral-medium', displayName: 'Mistral Medium' },
          { id: 'z-ai/glm-4.6:thinking', displayName: 'GLM 4.6 Thinking' },
        ],
      },
      {
        providerId: 'google',
        displayName: 'Google Gemini',
        defaultModelId: 'gemini-3.1-flash-image-preview',
        models: [
          {
            id: 'gemini-3.1-flash-image-preview',
            displayName: 'Gemini 3.1 Flash Image Preview',
          },
        ],
      },
    ],
  })),
  getVideoCatalogMock: vi.fn(async () => ({
    providers: [
      {
        providerId: 'nanogpt',
        displayName: 'NanoGPT',
        defaultModelId: 'video-model',
        models: [{ id: 'video-model', displayName: 'Video Model' }],
      },
    ],
  })),
  getModelsMock: vi.fn(async () => ({
    providerId: 'nanogpt',
    models: [
      { id: 'z-ai/glm-4.6:thinking', displayName: 'GLM 4.6 Thinking' },
      { id: 'mistral-medium', displayName: 'Mistral Medium' },
    ],
  })),
  getGatewayModelsMock: vi.fn(async () => ({
    providerId: 'nanogpt',
    models: [],
  })),
  getOwnProviderCredentialsMock: vi.fn(async () => [
    {
      id: 'credential-1',
      userUuid: 'user-1',
      providerId: 'nanogpt',
      providerDisplayName: 'NanoGPT',
      label: 'primary',
      scope: 'user',
      maskedHint: '***oken',
      isActive: true,
      createdAt: '2026-04-17T00:00:00.000Z',
      updatedAt: '2026-04-17T00:00:00.000Z',
      lastUsedAt: null,
    },
  ]),
  getOwnProviderSettingsMock: vi.fn(async () => ({
    userUuid: 'user-1',
    defaultProviderId: 'nanogpt',
    defaultModel: 'z-ai/glm-4.6:thinking',
    defaultImageProviderId: 'nanogpt',
    defaultImageModel: 'mistral-medium',
  })),
  useSessionMock: vi.fn(),
  updateOwnProviderCredentialMock: vi.fn(async () => ({
    id: 'credential-1',
    userUuid: 'user-1',
    providerId: 'nanogpt',
    providerDisplayName: 'NanoGPT',
    label: 'main',
    scope: 'user',
    maskedHint: '***oken',
    isActive: true,
    createdAt: '2026-04-17T00:00:00.000Z',
    updatedAt: '2026-04-17T00:00:00.000Z',
    lastUsedAt: null,
  })),
  updateOwnProviderSettingsMock: vi.fn(async () => ({
    userUuid: 'user-1',
    defaultProviderId: 'nanogpt',
    defaultModel: 'mistral-medium',
    defaultImageProviderId: 'nanogpt',
    defaultImageModel: 'mistral-medium',
  })),
}));

vi.mock('../lib/use-runtime-config', () => ({
  useRuntimeConfig: () => ({
    data: runtimeConfigData,
  }),
}));

vi.mock('../lib/use-session', () => ({
  useSession: useSessionMock,
}));

vi.mock('../lib/api-client', () => ({
  adminApiClient: {
    createOwnProviderCredential: createOwnProviderCredentialMock,
    deleteOwnProviderCredential: deleteOwnProviderCredentialMock,
    getOwnImageCatalog: getImageCatalogMock,
    getOwnVideoCatalog: getVideoCatalogMock,
    getOwnModels: getModelsMock,
    getOwnProviderCredentials: getOwnProviderCredentialsMock,
    getOwnProviderSettings: getOwnProviderSettingsMock,
    updateOwnProviderCredential: updateOwnProviderCredentialMock,
    updateOwnProviderSettings: updateOwnProviderSettingsMock,
  },
}));

vi.mock('../lib/gateway-api-client', () => ({
  gatewayApiClient: { getGatewayModels: getGatewayModelsMock },
}));

beforeEach(() => {
  createOwnProviderCredentialMock.mockClear();
  deleteOwnProviderCredentialMock.mockClear();
  getImageCatalogMock.mockClear();
  getVideoCatalogMock.mockClear();
  getVideoCatalogMock.mockResolvedValue({
    providers: [
      {
        providerId: 'nanogpt',
        displayName: 'NanoGPT',
        defaultModelId: 'video-model',
        models: [{ id: 'video-model', displayName: 'Video Model' }],
      },
    ],
  });
  getModelsMock.mockClear();
  getGatewayModelsMock.mockReset();
  getGatewayModelsMock.mockResolvedValue({ providerId: 'nanogpt', models: [] });
  getOwnProviderCredentialsMock.mockClear();
  getOwnProviderSettingsMock.mockClear();
  updateOwnProviderCredentialMock.mockClear();
  updateOwnProviderSettingsMock.mockClear();
  useSessionMock.mockReset();
  useSessionMock.mockReturnValue({
    data: {
      activeTenantId: 'tenant-1',
      activeTenantSlug: 'tenant-one',
      availableTenants: [
        {
          id: 'tenant-1',
          slug: 'tenant-one',
          displayName: 'Tenant One',
          roles: ['user'],
          isDirectMember: true,
        },
      ],
    },
  });
  runtimeConfigData.supportedProviders = [
    { providerId: 'nanogpt', displayName: 'NanoGPT' },
    { providerId: 'ollama', displayName: 'Ollama' },
    { providerId: 'groq', displayName: 'Groq' },
    { providerId: 'google', displayName: 'Google Gemini' },
    { providerId: 'mistral', displayName: 'Mistral' },
    { providerId: 'deepseek', displayName: 'DeepSeek' },
    { providerId: 'xai', displayName: 'xAI Grok' },
    { providerId: 'openai', displayName: 'OpenAI' },
    { providerId: 'anthropic', displayName: 'Anthropic Claude' },
  ];
  getModelsMock.mockResolvedValue({
    providerId: 'nanogpt',
    models: [
      { id: 'z-ai/glm-4.6:thinking', displayName: 'GLM 4.6 Thinking' },
      { id: 'mistral-medium', displayName: 'Mistral Medium' },
    ],
  });
  getOwnProviderCredentialsMock.mockResolvedValue([
    {
      id: 'credential-1',
      userUuid: 'user-1',
      providerId: 'nanogpt',
      providerDisplayName: 'NanoGPT',
      label: 'primary',
      scope: 'user',
      maskedHint: '***oken',
      isActive: true,
      createdAt: '2026-04-17T00:00:00.000Z',
      updatedAt: '2026-04-17T00:00:00.000Z',
      lastUsedAt: null,
    },
  ]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: 'nanogpt',
    defaultModel: 'z-ai/glm-4.6:thinking',
    defaultImageProviderId: 'nanogpt',
    defaultImageModel: 'mistral-medium',
  });
  getImageCatalogMock.mockResolvedValue({
    providers: [
      {
        providerId: 'nanogpt',
        displayName: 'NanoGPT',
        defaultModelId: 'mistral-medium',
        models: [
          { id: 'mistral-medium', displayName: 'Mistral Medium' },
          { id: 'z-ai/glm-4.6:thinking', displayName: 'GLM 4.6 Thinking' },
        ],
      },
      {
        providerId: 'google',
        displayName: 'Google Gemini',
        defaultModelId: 'gemini-3.1-flash-image-preview',
        models: [
          {
            id: 'gemini-3.1-flash-image-preview',
            displayName: 'Gemini 3.1 Flash Image Preview',
          },
        ],
      },
    ],
  });
});

test('ProvidersPage lets the user edit their own credential token', async () => {
  const user = userEvent.setup();

  renderWithProviders(<ProvidersPage />);

  expect(
    screen.getByText('Active tenant: Tenant One (tenant-one)'),
  ).toBeInTheDocument();
  await user.click(await screen.findByRole('button', { name: 'Edit' }));

  expect(
    await screen.findByRole('heading', { name: 'Edit provider credential' }),
  ).toBeInTheDocument();

  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(screen.getByTestId('providers-label-input'), 'main');
  await user.type(
    screen.getByTestId('providers-token-input'),
    'rotated-secret-token',
  );
  await user.click(screen.getByRole('button', { name: 'Update credential' }));

  await waitFor(() =>
    expect(updateOwnProviderCredentialMock).toHaveBeenCalledWith(
      'credential-1',
      {
        label: 'main',
        apiToken: 'rotated-secret-token',
      },
    ),
  );
}, 20_000);

test('ProvidersPage shows the current gateway defaults and loads models for the selected provider', async () => {
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: 'nanogpt',
    defaultModel: 'z-ai/glm-4.6:thinking',
    defaultImageProviderId: 'nanogpt',
    defaultImageModel: 'mistral-medium',
    defaultVideoProviderId: 'nanogpt',
    defaultVideoModel: 'video-model',
  });
  renderWithProviders(<ProvidersPage />);

  expect(
    await screen.findByText('Current gateway defaults'),
  ).toBeInTheDocument();
  expect(getModelsMock).toHaveBeenCalledWith('nanogpt');
  const defaults = screen.getByText('Current gateway defaults').closest('[role="alert"]');
  expect(defaults).not.toBeNull();
  expect(defaults).toHaveTextContent('Chat provider: NanoGPT');
  expect(defaults).toHaveTextContent('Image provider: NanoGPT');
  expect(defaults).toHaveTextContent('Video provider: NanoGPT');
  expect(defaults).toHaveTextContent('Video model: video-model');
  expect((await screen.findAllByText('Video default provider')).length).toBeGreaterThan(0);
  await userEvent.setup().click(screen.getByText('primary', { selector: '.provider-credential-summary-copy *' }));
  expect((await screen.findAllByText(/Used by gateway video defaults/)).length).toBeGreaterThan(0);
  expect(
    screen.getByText(
      /Anthropic, Groq, and Ollama do not currently expose image generation or image editing/,
    ),
  ).toBeInTheDocument();
  expect(
    screen.getByTestId('providers-default-image-provider'),
  ).toHaveTextContent('NanoGPT');
});

test('ProvidersPage disables and re-enables a user credential without a secret', async () => {
  let isActive = true;
  const credential = {
    id: 'credential-1', userUuid: 'user-1', providerId: 'nanogpt',
    providerDisplayName: 'NanoGPT', label: 'primary', scope: 'user' as const,
    maskedHint: '***oken', createdAt: '2026-04-17T00:00:00.000Z',
    updatedAt: '2026-04-17T00:00:00.000Z', lastUsedAt: null,
  };
  getOwnProviderCredentialsMock.mockImplementation(async () => [{ ...credential, isActive }]);
  updateOwnProviderCredentialMock.mockImplementation(async (_id, payload) => {
    isActive = payload.isActive;
    return { ...credential, isActive };
  });
  const user = userEvent.setup();
  renderWithProviders(<ProvidersPage />);
  await user.click((await screen.findAllByTestId('providers-toggle-credential-credential-1'))[0]!);
  await waitFor(() => expect(updateOwnProviderCredentialMock).toHaveBeenCalledWith('credential-1', { isActive: false }));
  await waitFor(() => expect(screen.getAllByText('Disabled').length).toBeGreaterThan(0));
  expect(screen.getByText('Credential disabled.')).toBeInTheDocument();
  await user.click((await screen.findAllByTestId('providers-toggle-credential-credential-1'))[0]!);
  await waitFor(() => expect(updateOwnProviderCredentialMock).toHaveBeenCalledWith('credential-1', { isActive: true }));
  await waitFor(() => expect(screen.getByText('Credential enabled.')).toBeInTheDocument());
  expect(getOwnProviderCredentialsMock.mock.calls.length).toBeGreaterThanOrEqual(3);
});

test('ProvidersPage reports a failed credential status update', async () => {
  updateOwnProviderCredentialMock.mockRejectedValueOnce(new Error('failure'));
  const user = userEvent.setup();
  renderWithProviders(<ProvidersPage />);
  await user.click((await screen.findAllByTestId('providers-toggle-credential-credential-1'))[0]!);
  expect(await screen.findByText('Unable to update credential')).toBeInTheDocument();
  expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
});

test('ProvidersPage diagnoses effective and explicit gateway model visibility', async () => {
  const user = userEvent.setup();
  getGatewayModelsMock.mockResolvedValueOnce({ providerId: 'nanogpt', models: [
    { id: 'visible-model', displayName: 'Visible Model', capabilities: { reasoning: { supported: true, controls: ['effort'], source: { kind: 'provider-api', providerId: 'nanogpt', modelId: 'visible-model' } } } },
  ] });
  renderWithProviders(<ProvidersPage />);
  await user.click(screen.getByRole('button', { name: 'Test gateway /models' }));
  expect(await screen.findByText('visible-model')).toBeInTheDocument();
  expect(screen.getByText('Visible Model')).toBeInTheDocument();
  expect(screen.getByText('Supported')).toBeInTheDocument();
  expect(getGatewayModelsMock).toHaveBeenCalledWith(undefined);
  expect(screen.queryByText('mistral-medium')).not.toBeInTheDocument();
  await user.selectOptions(screen.getByRole('combobox', { name: 'Explicit provider' }), 'groq');
  await user.click(screen.getByRole('button', { name: 'Test selected provider' }));
  await waitFor(() => expect(getGatewayModelsMock).toHaveBeenCalledWith('groq'));
  expect(await screen.findByText(/No models are visible to you/)).toBeInTheDocument();
});

test('ProvidersPage shows gateway loading and sanitized errors', async () => {
  let rejectRequest: ((error: Error) => void) | undefined;
  getGatewayModelsMock.mockImplementationOnce(() => new Promise((_resolve, reject) => {
    rejectRequest = reject;
  }));
  const user = userEvent.setup();
  renderWithProviders(<ProvidersPage />);
  await user.click(screen.getByRole('button', { name: 'Test gateway /models' }));
  expect(screen.getByText('Loading gateway models…')).toBeInTheDocument();
  rejectRequest?.(new Error('internal stack trace'));
  expect(await screen.findByText('The gateway model request failed. Check your access and try again.')).toBeInTheDocument();
  expect(screen.queryByText('internal stack trace')).not.toBeInTheDocument();
});

test('ProvidersPage creates a new credential and ignores empty submit payloads', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  renderWithProviders(<ProvidersPage />);

  expect(
    await screen.findByText(
      'No credentials saved yet. Add one before setting gateway defaults.',
    ),
  ).toBeInTheDocument();

  const saveCredentialButton = screen.getByRole('button', {
    name: 'Save credential',
  });
  expect(saveCredentialButton).toBeDisabled();

  const credentialHeading = screen.getByRole('heading', {
    name: 'Add provider credential',
  });
  const credentialForm = credentialHeading.closest('form');
  expect(credentialForm).not.toBeNull();

  fireEvent.submit(credentialForm!);
  expect(createOwnProviderCredentialMock).not.toHaveBeenCalled();

  await user.type(
    screen.getByTestId('providers-token-input'),
    'fresh-secret-token',
  );
  await user.click(saveCredentialButton);

  await waitFor(() =>
    expect(createOwnProviderCredentialMock).toHaveBeenCalledWith({
      providerId: 'nanogpt',
      label: 'primary',
      apiToken: 'fresh-secret-token',
    }),
  );
});

test('ProvidersPage confirms credential deletion before removing it', async () => {
  const user = userEvent.setup();

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'My credentials' });
  const deleteButtons = await screen.findAllByTestId(
    'providers-delete-credential-credential-1',
  );
  await user.click(deleteButtons[0]!);

  const deleteModal = await screen.findByTestId(
    'providers-delete-credential-modal',
  );
  expect(deleteModal).toBeInTheDocument();
  expect(
    within(deleteModal).getByText(/This provider may stop working/i),
  ).toBeInTheDocument();

  await user.click(
    within(deleteModal).getByTestId('providers-delete-credential-confirm'),
  );

  await waitFor(() =>
    expect(deleteOwnProviderCredentialMock).toHaveBeenCalledWith(
      'credential-1',
    ),
  );
  await waitFor(() =>
    expect(
      screen.queryByText(/Delete the credential for/i),
    ).not.toBeInTheDocument(),
  );
});

test('ProvidersPage disables credential actions while a delete is pending', async () => {
  let resolveDelete: (() => void) | null = null;
  deleteOwnProviderCredentialMock.mockImplementationOnce(
    async () =>
      new Promise((resolve) => {
        resolveDelete = () => resolve({ deleted: true });
      }),
  );
  const user = userEvent.setup();

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'My credentials' });
  await user.click(
    (
      await screen.findAllByTestId('providers-delete-credential-credential-1')
    )[0]!,
  );

  const deleteModal = await screen.findByTestId(
    'providers-delete-credential-modal',
  );
  const confirmButton = within(deleteModal).getByTestId(
    'providers-delete-credential-confirm',
  );
  const cancelButton = within(deleteModal).getByRole('button', {
    name: 'Cancel',
  });

  await user.click(confirmButton);

  await waitFor(() => expect(confirmButton).toBeDisabled());
  expect(cancelButton).toBeDisabled();

  resolveDelete?.();
  await waitFor(() =>
    expect(deleteOwnProviderCredentialMock).toHaveBeenCalledWith(
      'credential-1',
    ),
  );
});

test('ProvidersPage keeps the delete modal open when deletion fails and allows cancel', async () => {
  const user = userEvent.setup();
  deleteOwnProviderCredentialMock.mockRejectedValueOnce(
    new Error('Delete failed'),
  );

  renderWithProviders(<ProvidersPage />);

  await user.click(
    (
      await screen.findAllByTestId('providers-delete-credential-credential-1')
    )[0]!,
  );

  const deleteModal = await screen.findByTestId(
    'providers-delete-credential-modal',
  );
  await user.click(
    within(deleteModal).getByTestId('providers-delete-credential-confirm'),
  );

  expect(
    await within(deleteModal).findByText(
      'Something went wrong. Please try again.',
    ),
  ).toBeInTheDocument();
  expect(deleteOwnProviderCredentialMock).toHaveBeenCalledWith('credential-1');

  await user.click(within(deleteModal).getByRole('button', { name: 'Cancel' }));
  await waitFor(() =>
    expect(
      screen.queryByText(/Delete the credential for/i),
    ).not.toBeInTheDocument(),
  );
});

test('ProvidersPage offers edit and replace actions after a credential conflict', async () => {
  const user = userEvent.setup();
  createOwnProviderCredentialMock.mockRejectedValueOnce(
    Object.assign(new Error('A credential already exists for this provider.'), {
      code: 'credential_already_exists',
      action: 'edit_or_replace_required',
      status: 409,
    }),
  );

  renderWithProviders(<ProvidersPage />);

  await user.type(
    screen.getByTestId('providers-token-input'),
    'fresh-secret-token',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  expect(
    await screen.findByRole('button', { name: 'Edit existing credential' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Replace existing credential' }),
  ).toBeInTheDocument();

  await user.click(
    screen.getByRole('button', { name: 'Edit existing credential' }),
  );
  expect(
    await screen.findByRole('heading', { name: 'Edit provider credential' }),
  ).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Cancel edit' }));
  createOwnProviderCredentialMock.mockRejectedValueOnce(
    Object.assign(new Error('A credential already exists for this provider.'), {
      code: 'credential_already_exists',
      action: 'edit_or_replace_required',
      status: 409,
    }),
  );

  await user.type(
    screen.getByTestId('providers-token-input'),
    'fresh-secret-token',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));
  await user.click(
    screen.getByRole('button', { name: 'Replace existing credential' }),
  );

  expect(
    await screen.findByRole('heading', { name: 'Replace provider credential' }),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/rotate the stored secret for this credential/i),
  ).toBeInTheDocument();

  await user.type(
    screen.getByTestId('providers-token-input'),
    'replacement-secret-token',
  );
  await user.click(screen.getByRole('button', { name: 'Update credential' }));

  await waitFor(() =>
    expect(updateOwnProviderCredentialMock).toHaveBeenCalledWith(
      'credential-1',
      {
        label: 'primary',
        apiToken: 'replacement-secret-token',
      },
    ),
  );
}, 20_000);

test('ProvidersPage lists Mistral and DeepSeek in the provider selector', async () => {
  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  const providerSelect = screen.getByLabelText('Provider');
  expect(providerSelect).toHaveTextContent('Mistral');
  expect(providerSelect).toHaveTextContent('DeepSeek');
});

test('ProvidersPage cancels credential edit mode and resets the form', async () => {
  const user = userEvent.setup();

  renderWithProviders(<ProvidersPage />);

  await user.click(await screen.findByRole('button', { name: 'Edit' }));
  expect(
    await screen.findByRole('heading', { name: 'Edit provider credential' }),
  ).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Cancel edit' }));

  expect(
    await screen.findByRole('heading', { name: 'Add provider credential' }),
  ).toBeInTheDocument();
  expect(screen.getByTestId('providers-label-input')).toHaveValue('primary');
  expect(screen.getByTestId('providers-token-input')).toHaveValue('');
});

test('ProvidersPage clears an invalid default model and saves gateway defaults', async () => {
  const user = userEvent.setup();

  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: 'nanogpt',
    defaultModel: 'model-that-no-longer-exists',
    defaultImageProviderId: 'nanogpt',
    defaultImageModel: 'mistral-medium',
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByText('Current gateway defaults');
  await waitFor(() => expect(getModelsMock).toHaveBeenCalledWith('nanogpt'));

  const saveDefaultsButton = screen.getByRole('button', {
    name: 'Save defaults',
  });
  await waitFor(() => expect(saveDefaultsButton).toBeEnabled());
  await user.click(saveDefaultsButton);

  await waitFor(() =>
    expect(updateOwnProviderSettingsMock).toHaveBeenCalledWith({
      defaultProviderId: 'nanogpt',
      defaultModel: null,
      defaultImageProviderId: 'nanogpt',
      defaultImageModel: null,
      defaultVideoProviderId: null,
      defaultVideoModel: null,
    }),
  );
});

test('ProvidersPage saves separate image gateway defaults', async () => {
  const user = userEvent.setup();

  renderWithProviders(<ProvidersPage />);

  await screen.findByText('Current gateway defaults');
  await waitFor(() =>
    expect(
      screen.getByTestId('providers-default-image-model'),
    ).not.toBeDisabled(),
  );
  const imageModelSelect = screen.getByTestId('providers-default-image-model');
  await user.clear(imageModelSelect);
  await user.type(imageModelSelect, 'GLM 4.6 Thinking');
  await user.keyboard('{Enter}');
  await waitFor(() => expect(imageModelSelect).toHaveValue('GLM 4.6 Thinking'));
  await user.click(screen.getByRole('button', { name: 'Save defaults' }));

  await waitFor(() =>
    expect(updateOwnProviderSettingsMock).toHaveBeenCalledWith({
      defaultProviderId: 'nanogpt',
      defaultModel: 'z-ai/glm-4.6:thinking',
      defaultImageProviderId: 'nanogpt',
      defaultImageModel: 'z-ai/glm-4.6:thinking',
      defaultVideoProviderId: null,
      defaultVideoModel: null,
    }),
  );
});

test('ProvidersPage offers Google video defaults when its credential and catalog are available', async () => {
  const user = userEvent.setup();
  getOwnProviderCredentialsMock.mockResolvedValue([
    {
      id: 'google-credential',
      userUuid: 'user-1',
      providerId: 'google',
      providerDisplayName: 'Google Gemini',
      label: 'primary',
      scope: 'user',
      maskedHint: '***oken',
      isActive: true,
      createdAt: '2026-04-17T00:00:00.000Z',
      updatedAt: '2026-04-17T00:00:00.000Z',
      lastUsedAt: null,
    },
  ]);
  getVideoCatalogMock.mockResolvedValue({
    providers: [
      {
        providerId: 'google',
        displayName: 'Google Gemini',
        defaultModelId: 'veo-3.1-generate-preview',
        models: [
          { id: 'veo-3.1-generate-preview', displayName: 'Veo 3.1' },
          { id: 'gemini-omni-1.1-flash', displayName: 'Gemini Omni 1.1 Flash' },
        ],
      },
    ],
  });

  renderWithProviders(<ProvidersPage />);
  const providerSelect = await screen.findByTestId(
    'providers-default-video-provider',
  );
  await waitFor(() =>
    expect(
      within(providerSelect).getByRole('option', { name: 'Google Gemini' }),
    ).toBeInTheDocument(),
  );
  fireEvent.change(providerSelect, { target: { value: 'google' } });
  const modelSelect = screen.getByTestId('providers-default-video-model');
  await waitFor(() => expect(modelSelect).not.toBeDisabled());
  await user.type(modelSelect, 'Gemini Omni 1.1 Flash');
  await user.keyboard('{Enter}');
  await waitFor(() => expect(modelSelect).toHaveValue('Gemini Omni 1.1 Flash'));
  await user.click(screen.getByRole('button', { name: 'Save defaults' }));

  await waitFor(() =>
    expect(updateOwnProviderSettingsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultVideoProviderId: 'google',
        defaultVideoModel: 'gemini-omni-1.1-flash',
      }),
    ),
  );
});

test('ProvidersPage surfaces model loading failures and raw provider fallback names', async () => {
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: 'custom-provider',
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });
  getModelsMock.mockRejectedValue(
    new Error('NanoGPT model directory is offline.'),
  );

  renderWithProviders(<ProvidersPage />);

  const currentDefaults = await screen.findByText('Current gateway defaults');
  const defaultsAlert = currentDefaults.closest('[role="alert"]');
  expect(defaultsAlert).not.toBeNull();
  expect(
    within(defaultsAlert!).getByText(/Chat provider: custom-provider/),
  ).toBeInTheDocument();

  expect(await screen.findByText('Model loading failed')).toBeInTheDocument();
  expect(
    screen.getByText('Something went wrong. Please try again.'),
  ).toBeInTheDocument();
});

test('ProvidersPage shows an xAI model access note when model loading fails', async () => {
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: 'xai',
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });
  getModelsMock.mockRejectedValue(
    new Error(
      'xAI model listing failed with status 500: Internal server error',
    ),
  );

  renderWithProviders(<ProvidersPage />);

  expect(await screen.findByText('Model loading failed')).toBeInTheDocument();
  expect(
    screen.getByText(
      /xAI's models endpoint returns the models available to the authenticating API key/i,
    ),
  ).toBeInTheDocument();
});

test('ProvidersPage marks default providers in both mobile and desktop credential views', async () => {
  renderWithProviders(<ProvidersPage />);

  expect(
    await screen.findByText('Current gateway defaults'),
  ).toBeInTheDocument();

  const chatDefaultLabels = await screen.findAllByText('Chat default provider');
  const imageDefaultLabels = await screen.findAllByText(
    'Image default provider',
  );
  expect(chatDefaultLabels.length).toBeGreaterThanOrEqual(1);
  expect(imageDefaultLabels.length).toBeGreaterThanOrEqual(1);
});

test('ProvidersPage creates an Ollama endpoint credential with a base URL', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  createOwnProviderCredentialMock.mockResolvedValueOnce({
    id: 'credential-ollama-1',
    userUuid: 'user-1',
    providerId: 'ollama',
    providerDisplayName: 'Ollama',
    label: 'local-ollama',
    scope: 'user',
    maskedHint: 'http://127.0.0.1:11434/v1',
    isActive: true,
    createdAt: '2026-04-17T00:00:00.000Z',
    updatedAt: '2026-04-17T00:00:00.000Z',
    lastUsedAt: null,
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  await user.selectOptions(screen.getByLabelText('Provider'), 'ollama');

  expect(screen.getByText('Endpoint-based credential')).toBeInTheDocument();

  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(screen.getByTestId('providers-label-input'), 'local-ollama');
  await user.type(
    screen.getByTestId('providers-base-url-input'),
    'http://127.0.0.1:11434/v1',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  await waitFor(() =>
    expect(createOwnProviderCredentialMock).toHaveBeenCalledWith({
      providerId: 'ollama',
      label: 'local-ollama',
      apiToken: undefined,
      baseUrl: 'http://127.0.0.1:11434/v1',
    }),
  );
}, 20_000);

test('ProvidersPage blocks Ollama Cloud credentials without an API token', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  await user.selectOptions(screen.getByLabelText('Provider'), 'ollama');
  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(screen.getByTestId('providers-label-input'), 'ollama-cloud');
  await user.type(
    screen.getByTestId('providers-base-url-input'),
    'https://ollama.com',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  expect(
    await screen.findByText(
      'Ollama cloud credentials on ollama.com require an API token.',
    ),
  ).toBeInTheDocument();
  expect(createOwnProviderCredentialMock).not.toHaveBeenCalled();
});

test('ProvidersPage shows the xAI Grok billing warning and blocks missing tokens', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  await user.selectOptions(screen.getByLabelText('Provider'), 'xai');
  await waitFor(() =>
    expect(document.body.textContent ?? '').toMatch(
      /xAI Grok support is certified.*usage is billed through your xAI account/i,
    ),
  );

  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(screen.getByTestId('providers-label-input'), 'grok-primary');
  await user.type(
    screen.getByTestId('providers-base-url-input'),
    'https://api.x.ai/v1',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  expect(
    await screen.findByText('xAI Grok credentials require an API token.'),
  ).toBeInTheDocument();
  expect(createOwnProviderCredentialMock).not.toHaveBeenCalled();
});

test('ProvidersPage shows the Google Gemini billing warning and blocks missing tokens', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  await user.selectOptions(screen.getByLabelText('Provider'), 'google');
  expect(
    screen.getByText(
      /Google Gemini support is validated.*free tier is subject to Google's rate limits.*usage is billed through your Google AI account/i,
    ),
  ).toBeInTheDocument();

  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(
    screen.getByTestId('providers-label-input'),
    'gemini-primary',
  );
  await user.type(
    screen.getByTestId('providers-base-url-input'),
    'https://generativelanguage.googleapis.com/v1beta/openai',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  expect(
    await screen.findByText('Google Gemini credentials require an API token.'),
  ).toBeInTheDocument();
  expect(createOwnProviderCredentialMock).not.toHaveBeenCalled();
});

test('ProvidersPage shows the OpenAI billing warning and blocks missing tokens', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  await user.selectOptions(screen.getByLabelText('Provider'), 'openai');
  expect(
    screen.getByText(
      /OpenAI support is certified.*usage is billed through your OpenAI account/i,
    ),
  ).toBeInTheDocument();

  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(
    screen.getByTestId('providers-label-input'),
    'openai-primary',
  );
  await user.type(
    screen.getByTestId('providers-base-url-input'),
    'https://api.openai.com/v1',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  expect(
    await screen.findByText('OpenAI credentials require an API token.'),
  ).toBeInTheDocument();
  expect(createOwnProviderCredentialMock).not.toHaveBeenCalled();
});

test('ProvidersPage shows the Anthropic billing warning and blocks missing tokens', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  await user.selectOptions(screen.getByLabelText('Provider'), 'anthropic');
  expect(
    screen.getByText(
      /Anthropic Claude support is native to the gateway and certified for the current chat contract.*usage is billed through your Anthropic account/i,
    ),
  ).toBeInTheDocument();

  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(
    screen.getByTestId('providers-label-input'),
    'anthropic-primary',
  );
  await user.type(
    screen.getByTestId('providers-base-url-input'),
    'https://api.anthropic.com',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  expect(
    await screen.findByText('Anthropic credentials require an API token.'),
  ).toBeInTheDocument();
  expect(createOwnProviderCredentialMock).not.toHaveBeenCalled();
});

test('ProvidersPage blocks Mistral credentials without an API token', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  await user.selectOptions(screen.getByLabelText('Provider'), 'mistral');
  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(
    screen.getByTestId('providers-label-input'),
    'mistral-primary',
  );
  await user.type(
    screen.getByTestId('providers-base-url-input'),
    'https://api.mistral.ai/v1',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  expect(
    await screen.findByText('Mistral credentials require an API token.'),
  ).toBeInTheDocument();
  expect(createOwnProviderCredentialMock).not.toHaveBeenCalled();
});

test('ProvidersPage blocks DeepSeek credentials without an API token', async () => {
  const user = userEvent.setup();

  getOwnProviderCredentialsMock.mockResolvedValue([]);
  getOwnProviderSettingsMock.mockResolvedValue({
    userUuid: 'user-1',
    defaultProviderId: null,
    defaultModel: null,
    defaultImageProviderId: null,
    defaultImageModel: null,
  });

  renderWithProviders(<ProvidersPage />);

  await screen.findByRole('heading', { name: 'Add provider credential' });

  await user.selectOptions(screen.getByLabelText('Provider'), 'deepseek');
  await user.clear(screen.getByTestId('providers-label-input'));
  await user.type(
    screen.getByTestId('providers-label-input'),
    'deepseek-primary',
  );
  await user.type(
    screen.getByTestId('providers-base-url-input'),
    'https://api.deepseek.com/v1',
  );
  await user.click(screen.getByRole('button', { name: 'Save credential' }));

  expect(
    await screen.findByText('DeepSeek credentials require an API token.'),
  ).toBeInTheDocument();
  expect(createOwnProviderCredentialMock).not.toHaveBeenCalled();
});

test('ProvidersPage filters searchable default-model catalogs', async () => {
  const user = userEvent.setup();
  renderWithProviders(<ProvidersPage />);

  const modelSelect = await screen.findByTestId('providers-default-model');
  await waitFor(() => expect(modelSelect).not.toBeDisabled());
  await user.clear(modelSelect);
  await user.type(modelSelect, 'mistral');
  expect(modelSelect).toHaveValue('mistral');
  await user.keyboard('{Enter}');

  await waitFor(() => expect(modelSelect).toHaveValue('Mistral Medium'));
});
