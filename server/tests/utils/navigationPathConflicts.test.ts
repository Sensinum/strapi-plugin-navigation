import {
  findNavigationPathConflicts,
  NavigationItemLimitError,
} from '../../../shared/navigationPathConflicts';
import { navigationItemCountMax } from '../../../shared/path';

const entry = (documentId: string, __type = 'api::page.page') => ({ __type, documentId });

describe('findNavigationPathConflicts', () => {
  it('reports nothing when every item renders at its own path', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'A', type: 'INTERNAL', path: '/a', related: entry('1') },
        { title: 'B', type: 'INTERNAL', path: '/b', related: entry('2') },
      ])
    ).toEqual([]);
  });

  it('does not compare the same segment under different parents', () => {
    expect(
      findNavigationPathConflicts([
        {
          title: 'About',
          type: 'WRAPPER',
          path: '/about',
          items: [{ title: 'Team', type: 'INTERNAL', path: 'team', related: entry('1') }],
        },
        {
          title: 'Blog',
          type: 'WRAPPER',
          path: '/blog',
          items: [{ title: 'Team blog', type: 'INTERNAL', path: 'team', related: entry('2') }],
        },
      ])
    ).toEqual([]);
  });

  it('compares the rendered path, so a manual path collides with a nested segment', () => {
    const conflicts = findNavigationPathConflicts([
      {
        title: 'About',
        type: 'WRAPPER',
        path: '/about',
        items: [{ title: 'Team', type: 'INTERNAL', path: 'team', related: entry('1') }],
      },
      {
        title: 'Manual',
        type: 'INTERNAL',
        path: '/about/team',
        isManualPath: true,
        related: entry('2'),
      },
    ]);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].path).toBe('/about/team');
    expect(conflicts[0].titles).toEqual(['Team', 'Manual']);
  });

  it('reports two different entries at the same path, at any depth in the navigation', () => {
    const conflicts = findNavigationPathConflicts([
      { title: 'First', type: 'INTERNAL', path: '/test', related: entry('1') },
      {
        title: 'Parent',
        type: 'WRAPPER',
        path: null,
        items: [{ title: 'Second', type: 'INTERNAL', path: 'test', related: entry('2') }],
      },
    ]);

    expect(conflicts.map((conflict) => conflict.path)).toEqual(['/test']);
    expect(conflicts[0].titles).toEqual(['First', 'Second']);
  });

  it('rejects the same entry twice under the same parent', () => {
    const conflicts = findNavigationPathConflicts([
      { title: 'One', type: 'INTERNAL', path: '/test', related: entry('1') },
      { title: 'Two', type: 'INTERNAL', path: '/test', related: entry('1') },
    ]);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].titles).toEqual(['One', 'Two']);
  });

  it('rejects the same entry twice under the same nested parent', () => {
    expect(
      findNavigationPathConflicts([
        {
          title: 'Parent',
          type: 'WRAPPER',
          path: '/parent',
          items: [
            { title: 'One', type: 'INTERNAL', path: 'test', related: entry('1') },
            { title: 'Two', type: 'INTERNAL', path: 'test', related: entry('1') },
          ],
        },
      ])
    ).toHaveLength(1);
  });

  it('allows the same entry at one path under different parents', () => {
    expect(
      findNavigationPathConflicts([
        {
          title: 'Parent A',
          type: 'WRAPPER',
          path: null,
          items: [{ title: 'One', type: 'INTERNAL', path: 'test', related: entry('1') }],
        },
        {
          title: 'Parent B',
          type: 'WRAPPER',
          path: null,
          items: [{ title: 'Two', type: 'INTERNAL', path: 'test', related: entry('1') }],
        },
      ])
    ).toEqual([]);
  });

  it('allows the same entry at the root and under a path-less parent', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'Root', type: 'INTERNAL', path: '/test', related: entry('1') },
        {
          title: 'Parent',
          type: 'WRAPPER',
          path: null,
          items: [{ title: 'Nested', type: 'INTERNAL', path: 'test', related: entry('1') }],
        },
      ])
    ).toEqual([]);
  });

  it('rejects the path when two of several same-entry items share a parent', () => {
    const conflicts = findNavigationPathConflicts([
      { title: 'Root', type: 'INTERNAL', path: '/test', related: entry('1') },
      {
        title: 'Parent',
        type: 'WRAPPER',
        path: null,
        items: [
          { title: 'One', type: 'INTERNAL', path: 'test', related: entry('1') },
          { title: 'Two', type: 'INTERNAL', path: 'test', related: entry('1') },
        ],
      },
    ]);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].titles).toEqual(['Root', 'One', 'Two']);
  });

  it('treats the same documentId under a different content type as a different entry', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'One', type: 'INTERNAL', path: '/test', related: entry('1', 'api::page.page') },
        { title: 'Two', type: 'INTERNAL', path: '/test', related: entry('1', 'api::news.news') },
      ])
    ).toHaveLength(1);
  });

  it('treats an INTERNAL item without a related entry as a different entry', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'One', type: 'INTERNAL', path: '/test', related: null },
        { title: 'Two', type: 'INTERNAL', path: '/test', related: null },
      ])
    ).toHaveLength(1);
  });

  it('never allows a WRAPPER to share a path', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'Wrapper', type: 'WRAPPER', path: '/test' },
        { title: 'Page', type: 'INTERNAL', path: '/test', related: entry('1') },
      ])
    ).toHaveLength(1);

    expect(
      findNavigationPathConflicts([
        { title: 'Wrapper A', type: 'WRAPPER', path: '/test' },
        { title: 'Wrapper B', type: 'WRAPPER', path: '/test' },
      ])
    ).toHaveLength(1);
  });

  it('ignores EXTERNAL items, even when they carry a path', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'External', type: 'EXTERNAL', path: '/test' },
        { title: 'Page', type: 'INTERNAL', path: '/test', related: entry('1') },
      ])
    ).toEqual([]);
  });

  it('ignores removed items and everything under them', () => {
    expect(
      findNavigationPathConflicts([
        {
          title: 'Removed',
          type: 'WRAPPER',
          path: '/test',
          removed: true,
          items: [{ title: 'Child', type: 'INTERNAL', path: 'child', related: entry('9') }],
        },
        { title: 'Page', type: 'INTERNAL', path: '/test', related: entry('1') },
        { title: 'Other', type: 'INTERNAL', path: '/child', related: entry('2') },
      ])
    ).toEqual([]);
  });

  it('never compares items without a segment, and children inherit their ancestor path', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'Empty A', type: 'WRAPPER', path: null },
        { title: 'Empty B', type: 'WRAPPER', path: 'null' },
        { title: 'Empty C', type: 'WRAPPER', path: '' },
      ])
    ).toEqual([]);

    expect(
      findNavigationPathConflicts([
        {
          title: 'No segment',
          type: 'WRAPPER',
          path: null,
          items: [{ title: 'Nested', type: 'INTERNAL', path: 'team', related: entry('1') }],
        },
        { title: 'Root', type: 'INTERNAL', path: '/team', related: entry('2') },
      ])
    ).toHaveLength(1);
  });

  it('names untitled items as Untitled', () => {
    const [conflict] = findNavigationPathConflicts([
      { title: '', type: 'INTERNAL', path: '/test', related: entry('1') },
      { type: 'INTERNAL', path: '/test', related: entry('2') },
    ]);

    expect(conflict.titles).toEqual(['Untitled', 'Untitled']);
  });

  it('returns the conflicting item objects so callers can mark them', () => {
    const first = { title: 'First', type: 'INTERNAL', path: '/test', related: entry('1') };
    const second = { title: 'Second', type: 'INTERNAL', path: '/test', related: entry('2') };

    const [conflict] = findNavigationPathConflicts([first, second]);

    expect(conflict.items[0]).toBe(first);
    expect(conflict.items[1]).toBe(second);
  });

  it('accepts exactly the item limit', () => {
    const items = Array.from({ length: navigationItemCountMax }, (_, index) => ({
      title: `Item ${index}`,
      type: 'WRAPPER',
      path: `/item-${index}`,
    }));

    expect(findNavigationPathConflicts(items)).toEqual([]);
  });

  it('refuses a walk larger than the item limit with a typed error', () => {
    const items = Array.from({ length: navigationItemCountMax + 1 }, (_, index) => ({
      title: `Item ${index}`,
      type: 'WRAPPER',
      path: `/item-${index}`,
    }));

    expect(() => findNavigationPathConflicts(items)).toThrow(NavigationItemLimitError);
    expect(() => findNavigationPathConflicts(items)).toThrow(
      `Navigation item walk exceeded ${navigationItemCountMax} items`
    );
  });

  it('counts nested items toward the item limit', () => {
    const children = Array.from({ length: navigationItemCountMax }, (_, index) => ({
      title: `Child ${index}`,
      type: 'WRAPPER',
      path: `/child-${index}`,
    }));

    expect(() =>
      findNavigationPathConflicts([
        { title: 'Parent', type: 'WRAPPER', path: '/parent', items: children },
      ])
    ).toThrow(NavigationItemLimitError);
  });

  it('walks a deeply nested tree without growing the call stack', () => {
    const leaf = { title: 'Leaf', type: 'INTERNAL', path: '/leaf', related: entry('1') };
    const root = Array.from({ length: 5000 }).reduce<any>(
      (child) => ({ title: 'Level', type: 'WRAPPER', path: null, items: [child] }),
      leaf
    );

    expect(findNavigationPathConflicts([root, { ...leaf, related: entry('2') }])).toHaveLength(1);
  });

  it('lets the children of an EXTERNAL item start from the root, like the renderer', () => {
    const conflicts = findNavigationPathConflicts([
      {
        title: 'External',
        type: 'EXTERNAL',
        path: '/e',
        items: [{ title: 'Child', type: 'INTERNAL', path: 'x', related: entry('1') }],
      },
      { title: 'Root', type: 'INTERNAL', path: '/x', related: entry('2') },
    ]);

    expect(conflicts.map((conflict) => conflict.path)).toEqual(['/x']);
  });

  it('does not place the children of an EXTERNAL item under its own path', () => {
    expect(
      findNavigationPathConflicts([
        {
          title: 'External',
          type: 'EXTERNAL',
          path: '/e',
          items: [{ title: 'Child', type: 'INTERNAL', path: 'x', related: entry('1') }],
        },
        { title: 'Root', type: 'INTERNAL', path: '/e/x', related: entry('2') },
      ])
    ).toEqual([]);
  });

  it('reports a three-way conflict as one entry with every title in tree order', () => {
    const conflicts = findNavigationPathConflicts([
      { title: 'A', type: 'INTERNAL', path: '/test', related: entry('1') },
      { title: 'B', type: 'INTERNAL', path: '/test', related: entry('2') },
      { title: 'C', type: 'INTERNAL', path: '/test', related: entry('3') },
    ]);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].titles).toEqual(['A', 'B', 'C']);
  });

  it('reports every item at a path when one entry is repeated next to a different one', () => {
    const conflicts = findNavigationPathConflicts([
      { title: 'Same 1', type: 'INTERNAL', path: '/test', related: entry('1') },
      { title: 'Same 2', type: 'INTERNAL', path: '/test', related: entry('1') },
      { title: 'Other', type: 'INTERNAL', path: '/test', related: entry('2') },
    ]);

    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].titles).toEqual(['Same 1', 'Same 2', 'Other']);
  });

  it('reports a repeated entry next to a WRAPPER at the same path', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'Same 1', type: 'INTERNAL', path: '/test', related: entry('1') },
        { title: 'Same 2', type: 'INTERNAL', path: '/test', related: entry('1') },
        { title: 'Wrapper', type: 'WRAPPER', path: '/test' },
      ])
    ).toHaveLength(1);
  });

  it('reports each conflicting path once, in order of first appearance', () => {
    const conflicts = findNavigationPathConflicts([
      { title: 'A1', type: 'INTERNAL', path: '/a', related: entry('1') },
      { title: 'B1', type: 'INTERNAL', path: '/b', related: entry('3') },
      { title: 'A2', type: 'INTERNAL', path: '/a', related: entry('2') },
      { title: 'B2', type: 'INTERNAL', path: '/b', related: entry('4') },
    ]);

    expect(conflicts.map((conflict) => conflict.path)).toEqual(['/a', '/b']);
  });

  it('skips a removed parent with its conflicting children, and a removed child alone', () => {
    expect(
      findNavigationPathConflicts([
        {
          title: 'Removed parent',
          type: 'WRAPPER',
          path: null,
          removed: true,
          items: [
            { title: 'One', type: 'INTERNAL', path: 'x', related: entry('1') },
            { title: 'Two', type: 'INTERNAL', path: 'x', related: entry('2') },
          ],
        },
      ])
    ).toEqual([]);

    expect(
      findNavigationPathConflicts([
        { title: 'Kept', type: 'INTERNAL', path: '/x', related: entry('1') },
        { title: 'Removed', type: 'INTERNAL', path: '/x', related: entry('2'), removed: true },
      ])
    ).toEqual([]);
  });

  it('accepts missing and null child lists', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'A', type: 'WRAPPER', path: '/a', items: null },
        { title: 'B', type: 'WRAPPER', path: '/b', items: undefined },
      ])
    ).toEqual([]);
  });

  it('treats the root path as one path, also against a manual root path', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'Home', type: 'WRAPPER', path: '/' },
        { title: 'Other home', type: 'WRAPPER', path: '/' },
      ])
    ).toHaveLength(1);

    expect(
      findNavigationPathConflicts([
        { title: 'Home', type: 'WRAPPER', path: '/' },
        { title: 'Manual home', type: 'WRAPPER', path: '/', isManualPath: true },
      ])
    ).toHaveLength(1);
  });

  it('collapses repeated slashes the way the renderer does', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'Double', type: 'WRAPPER', path: '//x' },
        { title: 'Single', type: 'WRAPPER', path: 'x' },
      ])
    ).toHaveLength(1);
  });

  it('compares paths as written, so case and a trailing slash on a manual path differ', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'Upper', type: 'WRAPPER', path: '/About' },
        { title: 'Lower', type: 'WRAPPER', path: '/about' },
      ])
    ).toEqual([]);

    expect(
      findNavigationPathConflicts([
        { title: 'Slash', type: 'WRAPPER', path: '/a/', isManualPath: true },
        { title: 'Bare', type: 'WRAPPER', path: '/a', isManualPath: true },
      ])
    ).toEqual([]);
  });

  it('treats an entry without a content type as a different entry', () => {
    expect(
      findNavigationPathConflicts([
        { title: 'One', type: 'INTERNAL', path: '/test', related: { documentId: '1' } },
        { title: 'Two', type: 'INTERNAL', path: '/test', related: { documentId: '1' } },
      ])
    ).toHaveLength(1);
  });
});
