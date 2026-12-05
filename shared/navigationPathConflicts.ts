import { composeNavigationPath, inheritedNavigationPath, navigationItemCountMax } from './path';

export interface PathConflictItem {
  title?: string | null;
  type?: string | null;
  path?: string | null;
  isManualPath?: boolean | null;
  removed?: boolean | null;
  related?: { __type?: string | null; documentId?: string | null } | null;
  items?: PathConflictItem[] | null;
}

/**
 * Thrown when a navigation lists more than `navigationItemCountMax` items.
 * It is a typed error so a caller can answer with a client error instead of a server failure.
 */
export class NavigationItemLimitError extends Error {}

export interface PathConflict<T extends PathConflictItem = PathConflictItem> {
  path: string;
  titles: string[];
  items: T[];
}

/**
 * Two items may share a rendered path only when both are INTERNAL, point to the same entry,
 * and sit under different parents. Siblings never share, so the default rule against duplicate
 * sibling paths still holds. A WRAPPER has no entry, so it never shares. A missing entry is
 * treated as a different entry.
 */
const shareKeyOf = (item: PathConflictItem): string | null => {
  if (item.type !== 'INTERNAL') {
    return null;
  }

  const { __type, documentId } = item.related ?? {};

  // NUL cannot appear in a content type uid or a documentId, so two different
  // entries never join into the same key.
  return __type && documentId ? `${__type}\u0000${documentId}` : null;
};

/**
 * Finds the rendered paths that more than one item would use, across the whole navigation.
 * Only INTERNAL and WRAPPER items take part, and removed items are skipped with their subtree.
 * Items without a segment are never compared, because they render no path of their own.
 *
 * The walk is iterative and bounded by `navigationItemCountMax`, so a large or malformed
 * payload fails fast instead of growing the stack or the work without limit.
 */
export const findNavigationPathConflicts = <T extends PathConflictItem>(
  items: T[]
): PathConflict<T>[] => {
  const pending: Array<{ item: T; ancestorPath: string | null | undefined; parent: T | null }> = [];
  let queuedCount = 0;

  // The bound is checked before each push, so `pending` never outgrows the limit,
  // even when a malformed payload lists a huge number of items at one level.
  const enqueue = (item: T, ancestorPath: string | null | undefined, parent: T | null): void => {
    queuedCount += 1;

    if (queuedCount > navigationItemCountMax) {
      throw new NavigationItemLimitError(
        `Navigation item walk exceeded ${navigationItemCountMax} items`
      );
    }

    pending.push({ item, ancestorPath, parent });
  };

  for (let index = items.length - 1; index >= 0; index -= 1) {
    enqueue(items[index], undefined, null);
  }

  const candidatesByPath = new Map<
    string,
    Array<{ item: T; shareKey: string | null; parent: T | null }>
  >();

  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    const { item, ancestorPath, parent } = next;

    // A removed item takes its subtree with it, so neither is compared.
    if (item.removed) {
      continue;
    }

    const renderedPath = composeNavigationPath(ancestorPath, item.path, !!item.isManualPath);

    if (renderedPath !== null && (item.type === 'INTERNAL' || item.type === 'WRAPPER')) {
      const candidates = candidatesByPath.get(renderedPath) ?? [];

      candidates.push({ item, shareKey: shareKeyOf(item), parent });
      candidatesByPath.set(renderedPath, candidates);
    }

    // The renderer starts the children of an EXTERNAL item from the root, because an external
    // link is not a route. The walk has to do the same, or it would judge paths nobody renders.
    const levelPath =
      item.type === 'EXTERNAL'
        ? undefined
        : (renderedPath ?? inheritedNavigationPath(ancestorPath));
    const children = item.items ?? [];

    for (let index = children.length - 1; index >= 0; index -= 1) {
      enqueue(children[index] as T, levelPath, item);
    }
  }

  const conflicts: PathConflict<T>[] = [];

  for (const [path, candidates] of candidatesByPath) {
    if (candidates.length < 2) {
      continue;
    }

    const [first] = candidates;
    const sameEntry =
      first.shareKey !== null && candidates.every(({ shareKey }) => shareKey === first.shareKey);
    // Root items count as one parent (`null`), so root siblings are siblings too.
    const parents = new Set(candidates.map((candidate) => candidate.parent));
    const sharable = sameEntry && parents.size === candidates.length;

    if (sharable) {
      continue;
    }

    conflicts.push({
      path,
      titles: candidates.map(({ item }) => item.title || 'Untitled'),
      items: candidates.map(({ item }) => item),
    });
  }

  return conflicts;
};
