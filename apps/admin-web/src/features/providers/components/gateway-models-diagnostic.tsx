import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Card, Group, Stack, Table, Text, Title } from '@mantine/core';

import { gatewayApiClient } from '../../../lib/gateway-api-client';
import type { ProviderModelSummary } from '../../../lib/api-client.types';

type Result = {
  providerId: string;
  models: ProviderModelSummary[];
  durationMs: number;
};

export function GatewayModelsDiagnostic({
  providerOptions,
}: {
  providerOptions: Array<{ value: string; label: string }>;
}) {
  const { t } = useTranslation('providers');
  const [providerId, setProviderId] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function testModels(explicitProviderId?: string) {
    setLoading(true);
    setResult(null);
    setError(null);
    const startedAt = performance.now();
    try {
      const response = await gatewayApiClient.getGatewayModels(explicitProviderId);
      setResult({ ...response, durationMs: Math.round(performance.now() - startedAt) });
    } catch (caught) {
      const failure = caught as { status?: number; message?: string };
      const message = failure.message ?? '';
      const key = /disabled for tenant/i.test(message)
        ? 'gatewayModels.providerDisabled'
        : /credential path|active tenant credential/i.test(message)
          ? 'gatewayModels.missingCredential'
          : failure.status === 502 || failure.status === 501
            ? 'gatewayModels.catalogUnavailable'
            : 'gatewayModels.requestFailed';
      setError(t(key));
    } finally {
      setLoading(false);
    }
  }

  const displayName = result
    ? providerOptions.find((option) => option.value === result.providerId)?.label ?? result.providerId
    : null;

  return (
    <Card className="section-card" mt="lg">
      <Stack gap="sm">
        <Title order={3}>{t('gatewayModels.title')}</Title>
        <Text size="sm" c="dimmed">{t('gatewayModels.description')}</Text>
        <Group align="end">
          <Button loading={loading} onClick={() => void testModels()}>
            {t('gatewayModels.testDefault')}
          </Button>
          <label htmlFor="gateway-model-provider">
            {t('gatewayModels.explicitProvider')}
            <select
              className="form-native-select"
              id="gateway-model-provider"
              onChange={(event) => setProviderId(event.currentTarget.value || null)}
              value={providerId ?? ''}
            >
              <option value="">{t('gatewayModels.chooseProvider')}</option>
              {providerOptions.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <Button disabled={!providerId} loading={loading} variant="light" onClick={() => void testModels(providerId ?? undefined)}>
            {t('gatewayModels.testSelected')}
          </Button>
        </Group>
        {loading ? <Text role="status">{t('gatewayModels.loading')}</Text> : null}
        {error ? <Alert color="red" title={t('gatewayModels.errorTitle')}>{error}</Alert> : null}
        {result ? (
          <>
            <Text>
              {t('gatewayModels.providerResult', { name: displayName, id: result.providerId })}
              {' · '}{t('gatewayModels.duration', { duration: result.durationMs })}
            </Text>
            {result.models.length ? (
              <Table striped>
                <Table.Thead><Table.Tr>
                  <Table.Th>{t('gatewayModels.modelId')}</Table.Th>
                  <Table.Th>{t('gatewayModels.displayName')}</Table.Th>
                  <Table.Th>{t('gatewayModels.reasoning')}</Table.Th>
                </Table.Tr></Table.Thead>
                <Table.Tbody>
                  {result.models.map((model) => (
                    <Table.Tr key={model.id}>
                      <Table.Td>{model.id}</Table.Td>
                      <Table.Td>{model.displayName}</Table.Td>
                      <Table.Td>
                        {model.capabilities?.reasoning
                          ? model.capabilities.reasoning.supported
                            ? t('gatewayModels.supported')
                            : t('gatewayModels.notSupported')
                          : t('gatewayModels.unknown')}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            ) : <Alert color="yellow">{t('gatewayModels.noModels')}</Alert>}
          </>
        ) : null}
      </Stack>
    </Card>
  );
}
