import {
  Box,
  Image,
  Popover,
  Stack,
  Text,
  Textarea,
  UnstyledButton,
} from '@mantine/core';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

type ReferencePromptInputProps = {
  'data-testid': string;
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  references: readonly { id: string; label: string; previewUrl: string }[];
};

export function ReferencePromptInput({
  value,
  onChange,
  references,
  ...inputProps
}: ReferencePromptInputProps) {
  const { t } = useTranslation('common');
  const listId = useId();
  const textarea = useRef<HTMLTextAreaElement>(null);
  const nextCaret = useRef<number | null>(null);
  const [caret, setCaret] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const mention = caret === null
    ? null
    : /(?:^|[\s([{])@([\p{L}\p{N}_-]*)$/u.exec(value.slice(0, caret));
  const query = mention?.[1]?.toLowerCase() ?? '';
  const options = references
    .map((reference, index) => ({ ...reference, token: `@image${index + 1}` }))
    .filter((reference) =>
      reference.token.slice(1).startsWith(query) ||
      reference.label.toLowerCase().includes(query),
    );
  const opened = Boolean(mention && !dismissed && options.length);
  const selectedIndex = Math.min(activeIndex, options.length - 1);

  useLayoutEffect(() => {
    if (nextCaret.current !== null) {
      textarea.current?.setSelectionRange(nextCaret.current, nextCaret.current);
      nextCaret.current = null;
    }
  }, [value]);

  useLayoutEffect(() => {
    if (opened) {
      document
        .getElementById(`${listId}-${selectedIndex}`)
        ?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [listId, opened, selectedIndex]);

  function updateCaret(input: HTMLTextAreaElement) {
    const position = input.selectionStart === input.selectionEnd
      ? input.selectionStart
      : null;
    if (position !== caret) {
      setCaret(position);
      setDismissed(false);
      setActiveIndex(0);
    }
  }

  function insert(token: string) {
    if (!mention || caret === null) return;
    const start = caret - mention[1].length - 1;
    const suffix = value.slice(caret);
    const separator = !suffix || /^[\p{L}\p{N}_@-]/u.test(suffix) ? ' ' : '';
    const nextValue = value.slice(0, start) + token + separator + suffix;
    const position = start + token.length + separator.length;
    if (nextValue === value) textarea.current?.setSelectionRange(position, position);
    else nextCaret.current = position;
    setCaret(position);
    setDismissed(true);
    onChange(nextValue);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      !opened || event.nativeEvent.isComposing ||
      event.ctrlKey || event.metaKey || event.altKey
    ) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((selectedIndex + step + options.length) % options.length);
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      insert(options[selectedIndex].token);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setDismissed(true);
    }
  }

  return (
    <Popover
      opened={opened}
      position="bottom-start"
      width="target"
      withRoles={false}
      withinPortal
    >
      <Popover.Target>
        <Textarea
          {...inputProps}
          autosize
          minRows={5}
          value={value}
          ref={textarea}
          description={references.length ? t('referencePrompt.hint') : undefined}
          aria-autocomplete="list"
          aria-controls={opened ? listId : undefined}
          aria-activedescendant={opened ? `${listId}-${selectedIndex}` : undefined}
          onBlur={() => setCaret(null)}
          onClick={(event) => updateCaret(event.currentTarget)}
          onSelect={(event) => updateCaret(event.currentTarget)}
          onChange={(event) => {
            setCaret(event.currentTarget.selectionStart);
            setDismissed(false);
            setActiveIndex(0);
            onChange(event.currentTarget.value);
          }}
          onKeyDown={handleKeyDown}
        />
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Stack
          aria-label={t('referencePrompt.options')}
          gap={2}
          id={listId}
          mah={240}
          role="listbox"
          style={{ overflowY: 'auto' }}
        >
          {options.map((option, index) => (
            <UnstyledButton
              aria-selected={index === selectedIndex}
              bg={index === selectedIndex ? 'var(--mantine-color-default-hover)' : undefined}
              id={`${listId}-${index}`}
              key={option.id}
              onClick={() => insert(option.token)}
              onMouseDown={(event) => event.preventDefault()}
              p={4}
              role="option"
              tabIndex={-1}
              style={{ display: 'flex', gap: 8, alignItems: 'center' }}
            >
              <Image alt="" flex="0 0 auto" h={32} radius="sm" src={option.previewUrl} w={32} />
              <Box miw={0}>
                <Text fw={600} size="sm">{option.token}</Text>
                <Text c="dimmed" size="xs" truncate title={option.label}>{option.label}</Text>
              </Box>
            </UnstyledButton>
          ))}
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
