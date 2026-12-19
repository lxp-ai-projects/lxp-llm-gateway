import { ActionIcon, Button, Group, Image, Stack, Text } from '@mantine/core';
import { IconStar, IconStarFilled } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import type { GatewayImageAssetSummary } from '../lib/api-client.types';

export function ReferenceFavoriteButton({ label, favorite, onToggle }: {
  label: string;
  favorite: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation('common');
  return (
    <ActionIcon
      aria-label={t('referenceLibrary.favorite', { label })}
      aria-pressed={favorite}
      color={favorite ? 'yellow' : 'gray'}
      onClick={onToggle}
      type="button"
      variant="light"
    >
      {favorite ? <IconStarFilled size={16} /> : <IconStar size={16} />}
    </ActionIcon>
  );
}

export function ReferenceSuggestions({ assets, mediaUrl, onSelect }: {
  assets: GatewayImageAssetSummary[];
  mediaUrl: (url: string) => string | undefined;
  onSelect: (asset: GatewayImageAssetSummary) => void;
}) {
  const { t } = useTranslation('common');
  if (!assets.length) return null;

  return (
    <Stack gap="xs" mb="sm">
      <Text fw={600} size="sm">{t('referenceLibrary.suggested')}</Text>
      <Group gap="xs">
        {assets.map((asset) => {
          const label = asset.label ?? t('referenceLibrary.untitled');
          return (
            <Button
              key={asset.id}
              aria-label={t('referenceLibrary.use', { label })}
              leftSection={
                <Image alt="" h={24} loading="lazy" radius="xs" src={mediaUrl(asset.contentUrl)} w={24} />
              }
              maw="100%"
              onClick={() => onSelect(asset)}
              size="sm"
              title={label}
              type="button"
              variant="light"
            >
              <Text component="span" size="sm" truncate>{label}</Text>
            </Button>
          );
        })}
      </Group>
    </Stack>
  );
}
