import { navigationItemCountMax } from '../../../src/utils/path';
import {
  assertDistinctSiblingPaths,
  buildReleaseCreateBody,
  cloneItemsForAnotherLocale,
  collectDocumentIds,
  documentIdsToRemove,
  ensureItemIdentities,
  isNavigationReleasesActive,
  nestNavigationItems,
  payloadsDiffer,
  publishPendingInTransaction,
  stripEditorFlags,
} from '../../../src/services/releases/payload';

describe('navigation releases payload', () => {
  it('is active only when the flag is on and Content Releases is loaded', () => {
    expect(isNavigationReleasesActive({ enabled: true, contentReleasesPluginLoaded: true })).toBe(
      true
    );
    expect(isNavigationReleasesActive({ enabled: true, contentReleasesPluginLoaded: false })).toBe(
      false
    );
    expect(isNavigationReleasesActive({ enabled: false, contentReleasesPluginLoaded: true })).toBe(
      false
    );
  });

  it('strips editor flags and removed items from the stored tree', () => {
    expect(
      stripEditorFlags([
        {
          documentId: 'keep',
          title: 'Keep',
          updated: true,
          items: [{ documentId: 'child', title: 'Child', removed: false }],
        },
        { documentId: 'drop', title: 'Drop', removed: true },
      ])
    ).toEqual([
      {
        documentId: 'keep',
        title: 'Keep',
        items: [{ documentId: 'child', title: 'Child' }],
      },
    ]);
  });

  it('collects nested document ids and lists live ids missing from the snapshot', () => {
    const items = [
      {
        documentId: 'a',
        title: 'A',
        items: [{ documentId: 'b', title: 'B' }],
      },
    ];

    expect(collectDocumentIds(items)).toEqual(['a', 'b']);
    expect(documentIdsToRemove(['a', 'b', 'gone'], items)).toEqual(['gone']);
  });

  it('drops item identities when a tree is copied onto another locale', () => {
    expect(
      cloneItemsForAnotherLocale([
        { id: 1, documentId: 'a', title: 'A', items: [{ id: 2, documentId: 'b', title: 'B' }] },
      ])
    ).toEqual([{ title: 'A', items: [{ title: 'B' }] }]);
  });

  it('assigns stable ids to items that do not have them yet', () => {
    const { items, nextId } = ensureItemIdentities(
      [{ title: 'New', items: [{ title: 'Nested', documentId: 'nested', id: 4 }] }],
      3
    );

    expect(items[0].id).toBe(3);
    expect(items[0].documentId).toEqual(expect.any(String));
    expect(items[0].items?.[0]).toMatchObject({ documentId: 'nested', id: 4 });
    expect(nextId).toBe(4);
  });

  it('detects a draft that differs from the published payload', () => {
    const published = { name: 'Main', payload: { visible: true, items: [] } };
    expect(payloadsDiffer(published, published)).toBe(false);
    expect(payloadsDiffer(published, { ...published, name: 'Other' })).toBe(true);
    expect(payloadsDiffer(undefined, published)).toBe(true);
  });

  it('omits releaseCondition unless this Strapi release type has the attribute', () => {
    expect(
      buildReleaseCreateBody({
        name: 'Launch',
        scheduledAt: '2026-12-01T10:00:00.000Z',
        timezone: 'Europe/Warsaw',
        releaseCondition: 'allow_partial',
        supportsReleaseCondition: false,
      })
    ).toEqual({
      name: 'Launch',
      scheduledAt: '2026-12-01T10:00:00.000Z',
      timezone: 'Europe/Warsaw',
    });

    expect(
      buildReleaseCreateBody({
        name: 'Launch',
        releaseCondition: 'all_or_nothing',
        supportsReleaseCondition: true,
      })
    ).toEqual({
      name: 'Launch',
      releaseCondition: 'all_or_nothing',
    });
  });

  it('does not store the disabled flag when a publish in the batch throws', async () => {
    const publish = jest
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('invalid'));
    const persistDisabledConfig = jest.fn();
    const transaction = jest.fn(async (run: () => Promise<void>) => {
      await run();
    });

    await expect(
      publishPendingInTransaction({
        pending: [
          { documentId: 'a', locale: 'en' },
          { documentId: 'b', locale: 'fr' },
        ],
        publish,
        transaction,
        persistDisabledConfig,
      })
    ).rejects.toThrow('invalid');

    expect(publish).toHaveBeenCalledTimes(2);
    expect(persistDisabledConfig).not.toHaveBeenCalled();
  });

  it('treats an items-only draft change as pending', () => {
    const published = { name: 'Main', payload: { items: [{ title: 'Home' }] } };

    expect(
      payloadsDiffer(published, { name: 'Main', payload: { items: [{ title: 'About' }] } })
    ).toBe(true);
  });

  it('rejects a sibling path used twice and a walk past the item cap', () => {
    expect(() =>
      assertDistinctSiblingPaths([
        { title: 'A', type: 'INTERNAL', path: '/a' },
        { title: 'B', type: 'INTERNAL', path: '/a' },
      ])
    ).toThrow(/Duplicate path/);

    expect(() =>
      stripEditorFlags(
        Array.from({ length: navigationItemCountMax + 1 }, (_, index) => ({ title: String(index) }))
      )
    ).toThrow(/exceeded 10000/);
  });

  it('rejects a parent cycle while nesting items', () => {
    expect(() =>
      nestNavigationItems([
        { documentId: 'a', title: 'A' },
        { documentId: 'b', title: 'B', parent: { documentId: 'a' } },
        { documentId: 'a', title: 'A', parent: { documentId: 'b' } },
      ])
    ).toThrow(/cycle/);
  });

  it('stores the disabled flag after every pending draft publishes', async () => {
    const publish = jest.fn();
    const persistDisabledConfig = jest.fn();
    let open = false;
    const transaction = jest.fn(async (run: () => Promise<void>) => {
      open = true;
      try {
        await run();
      } finally {
        open = false;
      }
    });
    publish.mockImplementation(async () => {
      expect(open).toBe(true);
    });
    persistDisabledConfig.mockImplementation(async () => {
      expect(open).toBe(true);
    });

    await publishPendingInTransaction({
      pending: [{ documentId: 'a', locale: 'en' }],
      publish,
      transaction,
      persistDisabledConfig,
    });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(persistDisabledConfig).toHaveBeenCalledTimes(1);
  });
});
