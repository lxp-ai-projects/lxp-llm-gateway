import { useQuery, useQueryClient } from '@tanstack/react-query';

import type { GatewayImageAssetSummary, GatewayImageReference } from './api-client.types';
import { useSession } from './use-session';

type Preference = { favorite: boolean; uses: number };
type Preferences = Record<string, Preference>;

function readPreferences(key: string): Preferences {
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) ?? '{}') as Preferences | null;
    return Object.fromEntries(Object.entries(stored ?? {}).filter(([, value]) =>
      typeof value?.favorite === 'boolean' &&
      Number.isSafeInteger(value.uses) &&
      value.uses >= 0,
    ));
  } catch {
    return {};
  }
}

export function useReferencePreferences() {
  const session = useSession().data;
  const scope = session?.userUuid && session.activeTenantId
    ? JSON.stringify([session.activeTenantId, session.userUuid])
    : null;
  const queryClient = useQueryClient();
  const queryKey = ['reference-preferences', scope];
  const storageKey = `lab-reference-preferences:v1:${scope}`;
  const { data: preferences = {} } = useQuery({
    queryKey,
    queryFn: () => readPreferences(storageKey),
    enabled: scope !== null,
    staleTime: Infinity,
  });

  function update(change: (next: Preferences) => void) {
    if (!scope) return;
    const next = { ...(queryClient.getQueryData<Preferences>(queryKey) ?? readPreferences(storageKey)) };
    change(next);
    queryClient.setQueryData(queryKey, next);
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Keep preferences usable for the current session when storage is unavailable.
    }
  }

  function isFavorite(assetId: string) {
    return preferences[assetId]?.favorite === true;
  }

  function toggleFavorite(assetId: string) {
    update((next) => {
      const current = next[assetId];
      if (current?.favorite && !current.uses) {
        delete next[assetId];
      } else {
        next[assetId] = { favorite: current?.favorite !== true, uses: current?.uses ?? 0 };
      }
    });
  }

  function recordUse(references: readonly GatewayImageReference[]) {
    const assetIds = new Set(references.flatMap((ref) => ref.type === 'asset' ? [ref.assetId] : []));
    if (!assetIds.size) return;
    update((next) => {
      for (const id of assetIds) {
        const current = next[id];
        next[id] = { favorite: current?.favorite === true, uses: (current?.uses ?? 0) + 1 };
      }
    });
  }

  function suggest(assets: GatewayImageAssetSummary[], selectedIds: ReadonlySet<string>) {
    const uses = (id: string) => preferences[id]?.uses ?? 0;
    return assets
      .filter(({ id }) => !selectedIds.has(id) && (isFavorite(id) || uses(id) > 0))
      .sort((a, b) => Number(isFavorite(b.id)) - Number(isFavorite(a.id)) || uses(b.id) - uses(a.id))
      .slice(0, 6);
  }

  function forget(assetId: string) {
    update((next) => { delete next[assetId]; });
  }

  return { scope, isFavorite, toggleFavorite, recordUse, suggest, forget };
}
