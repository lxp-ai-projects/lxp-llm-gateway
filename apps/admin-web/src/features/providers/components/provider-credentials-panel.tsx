import { useTranslation } from 'react-i18next';
import {
  Accordion,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { IconEdit, IconTrash } from '@tabler/icons-react';

import type { ProviderCredentialSummary } from '../../../lib/api-client';

type ProviderCredentialsPanelProps = {
  credentials: ProviderCredentialSummary[];
  currentDefaultModel: string | null;
  currentDefaultProviderDisplayName: string | null;
  currentDefaultProviderId: string | null;
  currentDefaultImageModel: string | null;
  currentDefaultImageProviderDisplayName: string | null;
  currentDefaultImageProviderId: string | null;
  currentDefaultVideoModel: string | null;
  currentDefaultVideoProviderDisplayName: string | null;
  currentDefaultVideoProviderId: string | null;
  credentialDeleteTarget: ProviderCredentialSummary | null;
  deleteCredentialError: string | null;
  deleteCredentialSuccessMessage: string | null;
  isDeleteCredentialPending: boolean;
  isToggleCredentialPending: boolean;
  toggleCredentialError: string | null;
  toggleCredentialSuccess: string | null;
  onToggleCredential: (credential: ProviderCredentialSummary) => void;
  onCancelDeleteCredential: () => void;
  onConfirmDeleteCredential: (credential: ProviderCredentialSummary) => void;
  onDeleteCredential: () => void;
  onEditCredential: (credential: {
    id: string;
    providerId: string;
    label: string;
  }) => void;
};

export function ProviderCredentialsPanel({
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
  credentialDeleteTarget,
  deleteCredentialError,
  deleteCredentialSuccessMessage,
  isDeleteCredentialPending,
  isToggleCredentialPending,
  toggleCredentialError,
  toggleCredentialSuccess,
  onToggleCredential,
  onCancelDeleteCredential,
  onConfirmDeleteCredential,
  onDeleteCredential,
  onEditCredential,
}: ProviderCredentialsPanelProps) {
  const { t } = useTranslation('providers');
  function renderCredentialActions(credential: ProviderCredentialSummary) {
    const disableActions = isDeleteCredentialPending || isToggleCredentialPending;

    return (
      <Group gap="xs">
        <Button
          data-testid={`providers-toggle-credential-${credential.id}`}
          disabled={disableActions}
          onClick={() => onToggleCredential(credential)}
          size="xs"
          variant="subtle"
        >
          {credential.isActive
            ? t('providerCredentialsPanel.disableCredential')
            : t('providerCredentialsPanel.enableCredential')}
        </Button>
        <Button
          data-testid={`providers-edit-credential-${credential.id}`}
          disabled={disableActions}
          leftSection={<IconEdit size={14} />}
          onClick={() => onEditCredential(credential)}
          size="xs"
          variant="light"
        >
          {t('providerCredentialsPanel.edit')}
        </Button>
        <Button
          color="red"
          data-testid={`providers-delete-credential-${credential.id}`}
          disabled={disableActions}
          leftSection={<IconTrash size={14} />}
          onClick={() => {
            onConfirmDeleteCredential(credential);
          }}
          size="xs"
          variant="subtle"
        >
          {t('providerCredentialsPanel.delete')}
        </Button>
      </Group>
    );
  }

  return (
    <Card className="section-card">
      <Stack gap="sm">
        <Title order={3}>{t('providerCredentialsPanel.myCredentials')}</Title>
        {deleteCredentialSuccessMessage ? (
          <Alert
            color="teal"
            title={t('providerCredentialsPanel.credentialDeleted')}
          >
            {t(deleteCredentialSuccessMessage)}
          </Alert>
        ) : null}
        {toggleCredentialSuccess ? (
          <Alert color="teal">{t(toggleCredentialSuccess)}</Alert>
        ) : null}
        {toggleCredentialError ? (
          <Alert color="red" title={t('providerCredentialsPanel.updateFailed')}>
            {toggleCredentialError}
          </Alert>
        ) : null}
        <div className="provider-credentials-mobile">
          <Accordion
            variant="separated"
            radius="lg"
            className="provider-credentials-accordion"
          >
            {credentials.map((credential) => (
              <Accordion.Item
                key={credential.id}
                value={credential.id}
                className="provider-credential-accordion-item"
              >
                <Accordion.Control>
                  <Group
                    justify="space-between"
                    gap="sm"
                    wrap="nowrap"
                    className="provider-credential-summary"
                  >
                    <div className="provider-credential-summary-copy">
                      <Group gap="xs">
                        <Text fw={700}>{credential.providerDisplayName}</Text>
                        {credential.providerId === 'ollama' ? (
                          <Badge color="blue" variant="light">
                            {t('providerCredentialsPanel.endpoint')}
                          </Badge>
                        ) : null}
                      </Group>
                      <Text size="sm" c="dimmed">
                        {credential.label}
                      </Text>
                    </div>
                    <Badge
                      color={credential.isActive ? 'moss' : 'gray'}
                      variant="light"
                    >
                      {credential.isActive
                        ? t('providerCredentialsPanel.active')
                        : t('providerCredentialsPanel.disabled')}
                    </Badge>
                  </Group>
                </Accordion.Control>
                <Accordion.Panel>
                  <Stack gap="sm">
                    <SimpleGrid cols={2} spacing="sm" verticalSpacing="sm">
                      <div>
                        <Text size="xs" tt="uppercase" fw={700} c="dimmed">
                          {t('providerCredentialsPanel.maskedValue')}
                        </Text>
                        <Text mt={4}>
                          {credential.maskedHint ??
                            t('providerCredentialsPanel.hidden')}
                        </Text>
                      </div>
                      <div>
                        <Text size="xs" tt="uppercase" fw={700} c="dimmed">
                          {t('providerCredentialsPanel.status')}
                        </Text>
                        <Text mt={4}>
                          {credential.isActive
                            ? t('providerCredentialsPanel.active')
                            : t('providerCredentialsPanel.disabled')}
                        </Text>
                      </div>
                    </SimpleGrid>
                    {currentDefaultProviderId === credential.providerId ||
                    currentDefaultImageProviderId === credential.providerId ||
                    currentDefaultVideoProviderId === credential.providerId ? (
                      <Alert
                        color="teal"
                        variant="light"
                        title={t('providerCredentialsPanel.gatewayDefault')}
                      >
                        {[
                          currentDefaultProviderId === credential.providerId
                            ? t('providerCredentialsPanel.usedByChatDefaults') : null,
                          currentDefaultImageProviderId === credential.providerId
                            ? t('providerCredentialsPanel.usedByImageDefaults') : null,
                          currentDefaultVideoProviderId === credential.providerId
                            ? t('providerCredentialsPanel.usedByVideoDefaults') : null,
                        ].filter(Boolean).join(' ')}
                      </Alert>
                    ) : null}
                    {credential.isActive && [currentDefaultProviderId, currentDefaultImageProviderId, currentDefaultVideoProviderId].includes(credential.providerId) ? (
                      <Text size="xs" c="orange">{t('providerCredentialsPanel.disableDefaultWarning')}</Text>
                    ) : null}
                    <Group justify="flex-start">
                      {renderCredentialActions(credential)}
                    </Group>
                  </Stack>
                </Accordion.Panel>
              </Accordion.Item>
            ))}
          </Accordion>
        </div>
        <Table highlightOnHover className="provider-credentials-desktop-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('providerCredentialsPanel.provider')}</Table.Th>
              <Table.Th>{t('providerCredentialsPanel.label')}</Table.Th>
              <Table.Th>{t('providerCredentialsPanel.maskedValue')}</Table.Th>
              <Table.Th>{t('providerCredentialsPanel.status')}</Table.Th>
              <Table.Th>{t('providerCredentialsPanel.actions')}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {credentials.map((credential) => (
              <Table.Tr key={credential.id}>
                <Table.Td>
                  <Stack gap={2}>
                    <Group gap="xs">
                      <Text>{credential.providerDisplayName}</Text>
                      {credential.providerId === 'ollama' ? (
                        <Badge color="blue" variant="light">
                          {t('providerCredentialsPanel.endpoint')}
                        </Badge>
                      ) : null}
                    </Group>
                    {currentDefaultProviderId === credential.providerId ? (
                      <Text c="dimmed" size="xs">
                        {t('providerCredentialsPanel.chatDefaultProvider')}
                      </Text>
                    ) : null}
                    {currentDefaultImageProviderId === credential.providerId ? (
                      <Text c="dimmed" size="xs">
                        {t('providerCredentialsPanel.imageDefaultProvider')}
                      </Text>
                    ) : null}
                    {currentDefaultVideoProviderId === credential.providerId ? (
                      <Text c="dimmed" size="xs">
                        {t('providerCredentialsPanel.videoDefaultProvider')}
                      </Text>
                    ) : null}
                  </Stack>
                </Table.Td>
                <Table.Td>{credential.label}</Table.Td>
                <Table.Td>
                  {credential.maskedHint ??
                    t('providerCredentialsPanel.hidden')}
                </Table.Td>
                <Table.Td>
                  {credential.isActive
                    ? t('providerCredentialsPanel.active')
                    : t('providerCredentialsPanel.disabled')}
                </Table.Td>
                <Table.Td>
                  <Stack gap="xs">
                    {renderCredentialActions(credential)}
                    {credential.isActive && [currentDefaultProviderId, currentDefaultImageProviderId, currentDefaultVideoProviderId].includes(credential.providerId) ? (
                      <Text size="xs" c="orange">{t('providerCredentialsPanel.disableDefaultWarning')}</Text>
                    ) : null}
                  </Stack>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>

        {!credentials.length ? (
          <Text c="dimmed" size="sm">
            {t('providerCredentialsPanel.noCredentialsSavedYetAddOneBefore')}
          </Text>
        ) : null}

        {currentDefaultProviderId || currentDefaultImageProviderId || currentDefaultVideoProviderId ? (
          <Alert
            color="teal"
            title={t('providerCredentialsPanel.currentGatewayDefaults')}
          >
            {t('providerCredentialsPanel.chatProviderValue', {
              value:
                currentDefaultProviderDisplayName ??
                t('providerCredentialsPanel.noneConfigured'),
            })}
            <br />
            {t('providerCredentialsPanel.chatModelValue', {
              value:
                currentDefaultModel ??
                t('providerCredentialsPanel.noneConfigured'),
            })}
            <br />
            {t('providerCredentialsPanel.imageProviderValue', {
              value:
                currentDefaultImageProviderDisplayName ??
                t('providerCredentialsPanel.noneConfigured'),
            })}
            <br />
            {t('providerCredentialsPanel.imageModelValue', {
              value:
                currentDefaultImageModel ??
                t('providerCredentialsPanel.noneConfigured'),
            })}
            <br />
            {t('providerCredentialsPanel.videoProviderValue', {
              value: currentDefaultVideoProviderDisplayName ?? t('providerCredentialsPanel.noneConfigured'),
            })}
            <br />
            {t('providerCredentialsPanel.videoModelValue', {
              value: currentDefaultVideoModel ?? t('providerCredentialsPanel.noneConfigured'),
            })}
          </Alert>
        ) : null}
      </Stack>
      <Modal
        centered
        onClose={
          isDeleteCredentialPending ? () => undefined : onCancelDeleteCredential
        }
        opened={credentialDeleteTarget !== null}
        title={t('providerCredentialsPanel.deleteCredential')}
      >
        <Stack data-testid="providers-delete-credential-modal" gap="sm">
          <Text>
            {t('providerCredentialsPanel.deleteTheCredentialFor')}{' '}
            <Text component="span" fw={700}>
              {credentialDeleteTarget?.providerDisplayName ??
                t('providerCredentialsPanel.unknownProvider')}
            </Text>{' '}
            {t('providerCredentialsPanel.withLabel')}{' '}
            <Text component="span" fw={700}>
              {credentialDeleteTarget?.label ??
                t('providerCredentialsPanel.unknownLabel')}
            </Text>
            ?
          </Text>
          <Alert
            color="red"
            title={t('providerCredentialsPanel.impact')}
            variant="light"
          >
            {t('providerCredentialsPanel.thisProviderMayStopWorkingUntilA')}
          </Alert>
          {deleteCredentialError ? (
            <Alert
              color="red"
              title={t('providerCredentialsPanel.unableToDeleteCredential')}
            >
              {deleteCredentialError}
            </Alert>
          ) : null}
          <Group justify="flex-end">
            <Button
              disabled={isDeleteCredentialPending}
              onClick={onCancelDeleteCredential}
              type="button"
              variant="subtle"
            >
              {t('providerCredentialsPanel.cancel')}
            </Button>
            <Button
              color="red"
              data-testid="providers-delete-credential-confirm"
              loading={isDeleteCredentialPending}
              onClick={onDeleteCredential}
              type="button"
            >
              {t('providerCredentialsPanel.deleteCredential')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}
