import {
  findNavigationPathConflicts,
  NavigationItemLimitError,
  type PathConflict,
  type PathConflictItem,
} from '../../../../../shared/navigationPathConflicts';
import {
  composeNavigationPath,
  inheritedNavigationPath,
  navigationItemCountMax,
  pathReserved,
  pathSegmentAbsent,
} from '../../../../../shared/path';

export {
  composeNavigationPath,
  inheritedNavigationPath,
  navigationItemCountMax,
  pathReserved,
  pathSegmentAbsent,
};

/**
 * One shared empty value, so a consumer comparing by identity is not woken by a fresh `Set`.
 */
export const noConflictingViewIds: ReadonlySet<number> = new Set();

const pathConflictsShownMax = 5;

/**
 * The conflicts the server would find in strict mode, or none when the check cannot run.
 * Empty when strict mode is off, so the admin never blocks or marks what the server would accept.
 * An over-limit navigation also gives none: the editor is not told off for a size the server
 * rejects anyway, and the server stays the one that decides on save.
 */
export const conflictingPaths = <T extends PathConflictItem>(
  items: T[],
  strictMode: boolean
): PathConflict<T>[] => {
  if (!strictMode) {
    return [];
  }

  try {
    return findNavigationPathConflicts(items);
  } catch (error) {
    if (error instanceof NavigationItemLimitError) {
      return [];
    }

    throw error;
  }
};

/**
 * The conflicts as one line for a notification, for example `"/test" (First, Second)`.
 * The list is capped, so a badly broken tree cannot fill the screen.
 */
export const describePathConflicts = (conflicts: PathConflict[]): string => {
  const shown = conflicts
    .slice(0, pathConflictsShownMax)
    .map(({ path, titles }) => `"${path}" (${titles.join(', ')})`)
    .join('; ');
  const hiddenCount = conflicts.length - pathConflictsShownMax;

  return hiddenCount > 0 ? `${shown}; +${hiddenCount}` : shown;
};

/**
 * The `viewId` of every item that takes part in a conflict, so the tree can mark them.
 */
export const conflictingViewIds = (
  items: Array<PathConflictItem & { viewId?: number | null }>,
  strictMode: boolean
): ReadonlySet<number> => {
  const viewIds = conflictingPaths(items, strictMode).flatMap(({ items: conflicted }) =>
    conflicted.flatMap(({ viewId }) => (typeof viewId === 'number' ? [viewId] : []))
  );

  return viewIds.length === 0 ? noConflictingViewIds : new Set(viewIds);
};

export interface ReservedPathItem {
  type?: string | null;
  path?: string | null;
  title?: string | null;
  items?: ReservedPathItem[] | null;
}

export const reservedPathTitles = (items: ReservedPathItem[]): string[] => {
  const pending: ReservedPathItem[] = [];

  for (let index = 0; index < items.length; index += 1) {
    pending.push(items[index]);
  }

  const seen = new Set<ReservedPathItem>();
  const titles: string[] = [];

  while (pending.length > 0) {
    const item = pending.pop();

    if (item === undefined || seen.has(item)) {
      continue;
    }

    seen.add(item);

    const visitedCount = seen.size;

    if (visitedCount > navigationItemCountMax) {
      throw new Error(`Navigation item walk exceeded ${navigationItemCountMax} items`);
    }

    if ((item.type === 'INTERNAL' || item.type === 'WRAPPER') && pathReserved(item.path)) {
      titles.push(item.title || 'Untitled');
    }

    const children = item.items ?? [];

    for (let index = 0; index < children.length; index += 1) {
      pending.push(children[index]);
    }
  }

  return titles;
};

/**
 * The path that this item's children build on. Uses the same rules as the server render API.
 */
export const navigationAbsolutePath = (
  levelPath: string,
  itemPath: string | null | undefined,
  isManualPath: boolean
): string =>
  composeNavigationPath(levelPath, itemPath, isManualPath) ?? inheritedNavigationPath(levelPath);
