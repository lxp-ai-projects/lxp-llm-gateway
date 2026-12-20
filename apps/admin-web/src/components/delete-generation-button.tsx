import { Alert, Button, Group, Modal, Stack, Text, type ButtonProps } from '@mantine/core';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getLocalizedErrorMessage } from '../i18n/errors';

export function DeleteGenerationButton({
  kind,
  label,
  disabled,
  size,
  onDelete,
}: {
  kind: 'image' | 'video';
  label: string;
  disabled?: boolean;
  size?: ButtonProps['size'];
  onDelete: () => Promise<unknown>;
}) {
  const { t } = useTranslation('common');
  const submitting = useRef(false);
  const [opened, setOpened] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (!submitting.current) {
      setOpened(false);
      setError(null);
    }
  }

  async function confirm() {
    if (submitting.current || disabled) {
      return;
    }
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      await onDelete();
      setOpened(false);
    } catch (failure) {
      setError(getLocalizedErrorMessage(failure));
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <Button
        color="red"
        disabled={disabled}
        onClick={() => setOpened(true)}
        size={size}
        variant="light"
      >
        {label}
      </Button>
      <Modal
        centered
        closeOnClickOutside={!pending}
        closeOnEscape={!pending}
        onClose={close}
        opened={opened}
        title={t(`deleteGeneration.${kind}.title`)}
        withCloseButton={false}
      >
        <Stack>
          <Text size="sm">{t(`deleteGeneration.${kind}.warning`)}</Text>
          {error ? (
            <Alert color="red" role="alert">{error}</Alert>
          ) : null}
          <Group justify="flex-end">
            <Button
              data-autofocus
              disabled={pending}
              onClick={close}
              variant="default"
            >
              {t('actions.cancel')}
            </Button>
            <Button
              color="red"
              disabled={disabled}
              loading={pending}
              onClick={() => void confirm()}
            >
              {t('actions.delete')}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </>
  );
}
