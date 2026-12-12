import {
  conflictingPaths,
  conflictingViewIds,
  describePathConflicts,
} from '../../src/pages/HomePage/utils/path';

const entry = (documentId: string) => ({ __type: 'api::page.page', documentId });

const twoConflictingItems = () => [
  { viewId: 11, title: 'First', type: 'INTERNAL', path: '/test', related: entry('1') },
  { viewId: 22, title: 'Second', type: 'INTERNAL', path: '/test', related: entry('2') },
];

const overTheLimit = () =>
  Array.from({ length: 10001 }, (_, index) => ({
    viewId: index,
    title: `Item ${index}`,
    type: 'WRAPPER',
    path: `/item-${index}`,
  }));

describe('conflictingViewIds', () => {
  it('marks nothing when strict mode is off', () => {
    expect(conflictingViewIds(twoConflictingItems(), false)).toEqual(new Set());
  });

  it('marks every item that takes part in a conflict when strict mode is on', () => {
    expect(conflictingViewIds(twoConflictingItems(), true)).toEqual(new Set([11, 22]));
  });

  it('marks nested conflicting items', () => {
    const items = [
      {
        viewId: 1,
        title: 'Parent',
        type: 'WRAPPER',
        path: null,
        items: [
          { viewId: 2, title: 'Nested', type: 'INTERNAL', path: 'test', related: entry('1') },
        ],
      },
      { viewId: 3, title: 'Other', type: 'INTERNAL', path: '/test', related: entry('2') },
    ];

    expect(conflictingViewIds(items, true)).toEqual(new Set([2, 3]));
  });

  it('marks the same entry twice under the same parent', () => {
    const items = [
      { viewId: 11, title: 'One', type: 'INTERNAL', path: '/test', related: entry('1') },
      { viewId: 22, title: 'Two', type: 'INTERNAL', path: '/test', related: entry('1') },
    ];

    expect(conflictingViewIds(items, true)).toEqual(new Set([11, 22]));
  });

  it('does not mark the same entry at one path under different parents', () => {
    const items = [
      {
        viewId: 1,
        title: 'Parent A',
        type: 'WRAPPER',
        path: null,
        items: [{ viewId: 2, title: 'One', type: 'INTERNAL', path: 'test', related: entry('1') }],
      },
      {
        viewId: 3,
        title: 'Parent B',
        type: 'WRAPPER',
        path: null,
        items: [{ viewId: 4, title: 'Two', type: 'INTERNAL', path: 'test', related: entry('1') }],
      },
    ];

    expect(conflictingViewIds(items, true)).toEqual(new Set());
  });

  it('marks nothing, instead of throwing, when the navigation is over the item limit', () => {
    expect(conflictingViewIds(overTheLimit(), true)).toEqual(new Set());
  });

  it('shares one empty set, so a context consumer is not re-rendered by a new identity', () => {
    expect(conflictingViewIds(twoConflictingItems(), false)).toBe(conflictingViewIds([], true));
  });

  it('skips removed items', () => {
    const items = [{ ...twoConflictingItems()[0], removed: true }, twoConflictingItems()[1]];

    expect(conflictingViewIds(items, true)).toEqual(new Set());
  });
});

describe('conflictingPaths', () => {
  it('returns nothing when strict mode is off', () => {
    expect(conflictingPaths(twoConflictingItems(), false)).toEqual([]);
  });

  it('describes each conflicting path with its item titles', () => {
    expect(conflictingPaths(twoConflictingItems(), true)).toMatchObject([
      { path: '/test', titles: ['First', 'Second'] },
    ]);
  });

  it('judges nothing, instead of throwing, when the navigation is over the item limit', () => {
    expect(conflictingPaths(overTheLimit(), true)).toEqual([]);
  });
});

describe('describePathConflicts', () => {
  const conflict = (index: number) => ({
    path: `/p${index}`,
    titles: [`X${index}`, `Y${index}`],
    items: [],
  });

  it('writes each conflict as a quoted path with its titles', () => {
    expect(describePathConflicts([conflict(1), conflict(2)])).toBe(
      '"/p1" (X1, Y1); "/p2" (X2, Y2)'
    );
  });

  it('caps the list and counts the rest', () => {
    const description = describePathConflicts(Array.from({ length: 8 }, (_, i) => conflict(i)));

    expect(description).toContain('"/p4" (X4, Y4)');
    expect(description).not.toContain('/p5');
    expect(description).toMatch(/; \+3$/);
  });
});
