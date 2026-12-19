import { randomUUID } from 'crypto';

import { NavigationError } from '../../app-errors';
import type { SnapshotTreeItem } from '../../schemas/snapshot';
import { navigationItemCountMax } from '../../utils/path';

export type { SnapshotTreeItem };

type ItemWalk = { count: number };

interface Entry {
  documentId: string;
  locale: string;
}

interface PublishPendingInTransactionInput {
  pending: Array<Entry>;
  publish: (entry: Entry) => Promise<void>;
  transaction: (run: () => Promise<void>) => Promise<unknown>;
  persistDisabledConfig: () => Promise<void>;
}

interface BuildReleaseCreateBody {
  name: string;
  scheduledAt?: string | null;
  timezone?: string | null;
  releaseCondition?: 'all_or_nothing' | 'allow_partial' | null;
  supportsReleaseCondition: boolean;
}

export const countNavigationItem = (walk: ItemWalk) => {
  walk.count += 1;

  if (walk.count > navigationItemCountMax) {
    throw new Error(`Navigation item walk exceeded ${navigationItemCountMax} items`);
  }
};

export const SNAPSHOT_UID = 'plugin::navigation.navigation-snapshot';
export const NAVIGATION_UID = 'plugin::navigation.navigation';
export const NAVIGATION_ITEM_UID = 'plugin::navigation.navigation-item';
export const RELEASE_UID = 'plugin::content-releases.release';
export const RELEASE_ACTION_UID = 'plugin::content-releases.release-action';

export const isNavigationReleasesActive = ({
  enabled,
  contentReleasesPluginLoaded,
}: {
  enabled: boolean;
  contentReleasesPluginLoaded: boolean;
}) => enabled === true && contentReleasesPluginLoaded === true;

export const stripEditorFlags = (
  items: SnapshotTreeItem[] = [],
  walk: ItemWalk = { count: 0 }
): SnapshotTreeItem[] =>
  items
    .filter((item) => !item.removed)
    .map(({ updated: _updated, removed: _removed, items: children, ...item }) => {
      countNavigationItem(walk);

      return {
        ...item,
        ...(children ? { items: stripEditorFlags(children, walk) } : {}),
      };
    });

export const collectDocumentIds = (
  items: SnapshotTreeItem[] = [],
  walk: ItemWalk = { count: 0 }
): string[] =>
  items.flatMap((item) => {
    countNavigationItem(walk);

    return [
      ...(typeof item.documentId === 'string' ? [item.documentId] : []),
      ...collectDocumentIds(item.items ?? [], walk),
    ];
  });

export const documentIdsToRemove = (
  liveDocumentIds: string[],
  items: SnapshotTreeItem[] = []
): string[] => {
  const desired = new Set(collectDocumentIds(items));

  return liveDocumentIds.filter((documentId) => !desired.has(documentId));
};

export const ensureItemIdentities = (
  items: SnapshotTreeItem[] = [],
  startId = 1,
  walk: ItemWalk = { count: 0 }
): { items: SnapshotTreeItem[]; nextId: number } => {
  let nextId = startId;

  const visit = (nodes: SnapshotTreeItem[]): SnapshotTreeItem[] =>
    nodes.map((item) => {
      countNavigationItem(walk);

      const id = typeof item.id === 'number' ? item.id : nextId++;
      const documentId = typeof item.documentId === 'string' ? item.documentId : randomUUID();
      const children = item.items ? visit(item.items) : undefined;

      return {
        ...item,
        id,
        documentId,
        ...(children ? { items: children } : {}),
      };
    });

  return { items: visit(items), nextId };
};

export const cloneItemsForAnotherLocale = (
  items: SnapshotTreeItem[] = [],
  walk: ItemWalk = { count: 0 }
): SnapshotTreeItem[] =>
  items.map(({ documentId: _documentId, id: _id, items: children, ...item }) => {
    countNavigationItem(walk);

    return {
      ...item,
      ...(children ? { items: cloneItemsForAnotherLocale(children, walk) } : {}),
    };
  });

export const assertDistinctSiblingPaths = (
  items: SnapshotTreeItem[] = [],
  parentTitle = 'root',
  walk: ItemWalk = { count: 0 }
) => {
  const titleForPath = new Map<string, string>();

  for (const item of items) {
    countNavigationItem(walk);

    if (item.type === 'INTERNAL' && typeof item.path === 'string' && item.path.length > 0) {
      const previousTitle = titleForPath.get(item.path);

      if (previousTitle) {
        throw new NavigationError(
          `Duplicate path:${item.path} in parent: ${parentTitle} for ${item.title} and ${previousTitle} items`,
          { parentTitle, path: item.path, errorTitles: [item.title, previousTitle] }
        );
      }

      titleForPath.set(item.path, String(item.title ?? ''));
    }

    if (item.items?.length) {
      assertDistinctSiblingPaths(item.items, String(item.title ?? parentTitle), walk);
    }
  }
};

export const nestNavigationItems = (flat: SnapshotTreeItem[] = []): SnapshotTreeItem[] => {
  const walk: ItemWalk = { count: 0 };
  const visiting = new Set<string>();
  const parentDocumentId = (item: SnapshotTreeItem) =>
    (item.parent as { documentId?: string } | undefined)?.documentId;

  const build = (item: SnapshotTreeItem): SnapshotTreeItem => {
    countNavigationItem(walk);

    if (item.documentId) {
      if (visiting.has(item.documentId)) {
        throw new Error(`Navigation item parent cycle at ${item.documentId}`);
      }

      visiting.add(item.documentId);
    }

    const children = item.documentId
      ? flat.filter((child) => parentDocumentId(child) === item.documentId).map(build)
      : [];

    if (item.documentId) {
      visiting.delete(item.documentId);
    }

    return { ...item, ...(children.length ? { items: children } : {}) };
  };

  return flat.filter((item) => !parentDocumentId(item)).map(build);
};

export const payloadsDiffer = (
  published: { name?: string; payload?: unknown } | null | undefined,
  draft: { name?: string; payload?: unknown }
) => {
  if (!published) {
    return true;
  }

  return (
    published.name !== draft.name ||
    JSON.stringify(published.payload ?? null) !== JSON.stringify(draft.payload ?? null)
  );
};

export const buildReleaseCreateBody = ({
  name,
  scheduledAt,
  timezone,
  releaseCondition,
  supportsReleaseCondition,
}: BuildReleaseCreateBody) => ({
  name,
  ...(scheduledAt ? { scheduledAt, timezone } : {}),
  ...(supportsReleaseCondition && releaseCondition ? { releaseCondition } : {}),
});

export const publishPendingInTransaction = async ({
  pending,
  publish,
  transaction,
  persistDisabledConfig,
}: PublishPendingInTransactionInput) => {
  await transaction(async () => {
    for (const entry of pending) {
      await publish(entry);
    }

    await persistDisabledConfig();
  });
};
