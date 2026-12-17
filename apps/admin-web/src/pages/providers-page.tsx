import { Alert, Grid, Stack } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { ProviderCredentialForm } from '../features/providers/components/provider-credential-form';
import { ProviderCredentialsPanel } from '../features/providers/components/provider-credentials-panel';
import { ProviderDefaultsForm } from '../features/providers/components/provider-defaults-form';
import { GatewayModelsDiagnostic } from '../features/providers/components/gateway-models-diagnostic';
import { useProvidersController } from '../features/providers/hooks/use-providers-controller';
import { PageHeader } from '../components/page-header';
import { getActiveTenantLabel } from '../lib/tenant-context';
import { useSession } from '../lib/use-session';

export function ProvidersPage() {
  const { t } = useTranslation('pages');
  const sessionQuery = useSession();
  const {
    apiToken,
    baseUrl,
    beginCredentialEdit,
    confirmDeleteCredential,
    credentialConflictPrompt,
    credentialDeleteTarget,
    credentialSubmitError,
    credentialValidationError,
    credentials,
    currentDefaultModel,
    currentDefaultProviderDisplayName,
    currentDefaultProviderId,
    currentDefaultImageModel,
    currentDefaultImageProviderDisplayName,
    currentDefaultImageProviderId,
    currentDefaultVideoModel,
    currentDefaultVideoProviderDisplayName,
    currentDefaultVideoProviderId,
    defaultModel,
    defaultModelOptions,
    defaultProviderId,
    defaultProviderOptions,
    defaultImageModel,
    defaultImageModelOptions,
    defaultImageProviderId,
    defaultImageProviderOptions,
    defaultVideoModel,
    defaultVideoModelOptions,
    defaultVideoProviderId,
    defaultVideoProviderOptions,
    deleteCredential,
    deleteCredentialError,
    deleteCredentialSuccessMessage,
    editingCredentialId,
    editingCredentialMode,
    handleCredentialSubmit,
    handleDefaultsSubmit,
    handleExistingCredentialEdit,
    handleExistingCredentialReplace,
    isDeleteCredentialPending,
    isToggleCredentialPending,
    toggleCredential,
    toggleCredentialError,
    toggleCredentialSuccess,
    isCredentialPending,
    isDefaultsPending,
    isModelLoading,
    isImageModelLoading,
    isVideoModelLoading,
    label,
    imageModelErrorMessage,
    modelErrorMessage,
    videoModelErrorMessage,
    onApiTokenChange,
    onBaseUrlChange,
    onCancelDeleteCredential,
    onDefaultModelChange,
    onDefaultProviderChange,
    onDefaultImageModelChange,
    onDefaultImageProviderChange,
    onDefaultVideoModelChange,
    onDefaultVideoProviderChange,
    onLabelChange,
    onProviderChange,
    providerId,
    providerOptions,
    providerSettingsDirty,
    resetCredentialForm,
  } = useProvidersController();

  return (
    <>
      <PageHeader
        title={t('providers.title')}
        description={t('providers.description')}
        context={getActiveTenantLabel(sessionQuery.data)}
      />
      <Grid>
        <Grid.Col span={{ base: 12, lg: 5 }}>
          <Stack gap="lg">
            <ProviderCredentialForm
              apiToken={apiToken}
              baseUrl={baseUrl}
              credentialConflictPrompt={credentialConflictPrompt}
              credentialSubmitError={credentialSubmitError}
              credentialValidationError={credentialValidationError}
              editingCredentialId={editingCredentialId}
              editingCredentialMode={editingCredentialMode}
              isPending={isCredentialPending}
              label={label}
              onApiTokenChange={onApiTokenChange}
              onBaseUrlChange={onBaseUrlChange}
              onCancelEdit={resetCredentialForm}
              onEditExistingCredential={handleExistingCredentialEdit}
              onLabelChange={onLabelChange}
              onProviderChange={onProviderChange}
              onReplaceExistingCredential={handleExistingCredentialReplace}
              onSubmit={handleCredentialSubmit}
              providerId={providerId}
              providerOptions={providerOptions}
            />

            <ProviderDefaultsForm
              defaultModel={defaultModel}
              defaultModelOptions={defaultModelOptions}
              defaultProviderId={defaultProviderId}
              defaultProviderOptions={defaultProviderOptions}
              defaultImageModel={defaultImageModel}
              defaultImageModelOptions={defaultImageModelOptions}
              defaultImageProviderId={defaultImageProviderId}
              defaultImageProviderOptions={defaultImageProviderOptions}
              defaultVideoModel={defaultVideoModel}
              defaultVideoModelOptions={defaultVideoModelOptions}
              defaultVideoProviderId={defaultVideoProviderId}
              defaultVideoProviderOptions={defaultVideoProviderOptions}
              isDirty={providerSettingsDirty}
              imageModelErrorMessage={imageModelErrorMessage}
              isImageModelLoading={isImageModelLoading}
              isVideoModelLoading={isVideoModelLoading}
              isModelLoading={isModelLoading}
              isPending={isDefaultsPending}
              modelErrorMessage={modelErrorMessage}
              videoModelErrorMessage={videoModelErrorMessage}
              onDefaultModelChange={onDefaultModelChange}
              onDefaultProviderChange={onDefaultProviderChange}
              onDefaultImageModelChange={onDefaultImageModelChange}
              onDefaultImageProviderChange={onDefaultImageProviderChange}
              onDefaultVideoModelChange={onDefaultVideoModelChange}
              onDefaultVideoProviderChange={onDefaultVideoProviderChange}
              onSubmit={handleDefaultsSubmit}
            />
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 7 }}>
          <ProviderCredentialsPanel
            credentials={credentials}
            currentDefaultModel={currentDefaultModel}
            currentDefaultProviderDisplayName={
              currentDefaultProviderDisplayName
            }
            currentDefaultProviderId={currentDefaultProviderId}
            credentialDeleteTarget={credentialDeleteTarget}
            currentDefaultImageModel={currentDefaultImageModel}
            currentDefaultImageProviderDisplayName={
              currentDefaultImageProviderDisplayName
            }
            currentDefaultImageProviderId={currentDefaultImageProviderId}
            currentDefaultVideoModel={currentDefaultVideoModel}
            currentDefaultVideoProviderDisplayName={currentDefaultVideoProviderDisplayName}
            currentDefaultVideoProviderId={currentDefaultVideoProviderId}
            deleteCredentialError={deleteCredentialError}
            deleteCredentialSuccessMessage={deleteCredentialSuccessMessage}
            isDeleteCredentialPending={isDeleteCredentialPending}
            isToggleCredentialPending={isToggleCredentialPending}
            toggleCredentialError={toggleCredentialError}
            toggleCredentialSuccess={toggleCredentialSuccess}
            onToggleCredential={toggleCredential}
            onCancelDeleteCredential={onCancelDeleteCredential}
            onConfirmDeleteCredential={confirmDeleteCredential}
            onDeleteCredential={deleteCredential}
            onEditCredential={beginCredentialEdit}
          />
        </Grid.Col>
      </Grid>
      <GatewayModelsDiagnostic key={sessionQuery.data?.activeTenantId} providerOptions={providerOptions} />
      <Alert color="blue" mt="lg" title={t('providers.boundaryTitle')}>
        {t('providers.boundaryDescription')}
      </Alert>
    </>
  );
}
