import { Core } from '@strapi/strapi';

import {
  applyPublishedSnapshot,
  hidePublishedNavigation,
} from '../../../src/services/releases/apply';
import {
  NAVIGATION_ITEM_UID,
  NAVIGATION_UID,
  SNAPSHOT_UID,
} from '../../../src/services/releases/payload';

jest.mock('../../../src/utils', () => ({
  ...jest.requireActual('../../../src/utils'),
  getPluginService: jest.fn(),
}));

jest.mock('../../../src/repositories', () => ({
  getGenericRepository: jest.fn(),
}));

jest.mock('../../../src/services/admin/utils', () => ({
  ...jest.requireActual('../../../src/services/admin/utils'),
  getCacheStatus: jest.fn(),
}));

import { getCacheStatus } from '../../../src/services/admin/utils';
import { getGenericRepository } from '../../../src/repositories';
import { getPluginService } from '../../../src/utils';

describe('applyPublishedSnapshot', () => {
  const emitEvent = jest.fn();
  const snapshotFindOne = jest.fn();
  const snapshotUpdate = jest.fn();
  const navigationCreate = jest.fn();
  const navigationUpdate = jest.fn();
  const itemFindMany = jest.fn();
  const itemCreate = jest.fn();
  const itemUpdate = jest.fn();
  const itemDelete = jest.fn();
  const updateMany = jest.fn();

  const strapi = {
    documents: jest.fn((uid: string) => {
      if (uid === SNAPSHOT_UID) {
        return { findOne: snapshotFindOne, update: snapshotUpdate };
      }

      if (uid === NAVIGATION_UID) {
        return { create: navigationCreate, update: navigationUpdate };
      }

      if (uid === NAVIGATION_ITEM_UID) {
        return {
          findMany: itemFindMany,
          create: itemCreate,
          update: itemUpdate,
          delete: itemDelete,
        };
      }

      throw new Error(`Unexpected uid ${uid}`);
    }),
    db: {
      query: jest.fn(() => ({ updateMany })),
    },
    plugin: jest.fn(),
  } as unknown as Core.Strapi;

  beforeEach(() => {
    jest.clearAllMocks();
    (getPluginService as jest.Mock).mockReturnValue({ emitEvent });
    (getCacheStatus as jest.Mock).mockResolvedValue({ enabled: false, hasCachePlugin: false });
    itemFindMany.mockResolvedValue([]);
    snapshotUpdate.mockResolvedValue({});
  });

  it('creates the live navigation and its items on the first publish', async () => {
    snapshotFindOne.mockResolvedValue({
      id: 1,
      documentId: 'snap-1',
      locale: 'en',
      name: 'Main',
      navigationDocumentId: null,
      payload: {
        visible: true,
        items: [
          {
            title: 'Home',
            type: 'WRAPPER',
            uiRouterKey: 'home',
            menuAttached: true,
            order: 0,
            collapsed: false,
          },
        ],
      },
    });
    navigationCreate.mockResolvedValue({ id: 9, documentId: 'nav-1' });
    itemCreate.mockResolvedValue({ id: 4, documentId: 'item-1' });

    await applyPublishedSnapshot({ strapi }, { documentId: 'snap-1', locale: 'en' });

    expect(navigationCreate).toHaveBeenCalledWith({
      locale: 'en',
      data: { name: 'Main', slug: 'main', visible: true },
    });
    expect(navigationUpdate).not.toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalledWith({
      where: { documentId: 'snap-1' },
      data: { navigationDocumentId: 'nav-1' },
    });
    expect(itemCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        locale: 'en',
        data: expect.objectContaining({ title: 'Home', master: 9, parent: null }),
      })
    );
    expect(itemDelete).not.toHaveBeenCalled();
    expect(emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'entry.update', uid: NAVIGATION_UID })
    );
  });

  it('purges the render cache when the cache plugin is enabled', async () => {
    const clearByRegexp = jest.fn();
    (getCacheStatus as jest.Mock).mockResolvedValue({ enabled: true, hasCachePlugin: true });
    (strapi.plugin as jest.Mock).mockReturnValue({
      service: () => ({ clearByRegexp }),
    });
    snapshotFindOne.mockResolvedValue({
      id: 1,
      documentId: 'snap-1',
      locale: 'en',
      name: 'Main',
      navigationDocumentId: 'nav-1',
      payload: { slug: 'main', visible: true, items: [] },
    });
    navigationUpdate.mockResolvedValue({ id: 9, documentId: 'nav-1' });

    await applyPublishedSnapshot({ strapi }, { documentId: 'snap-1', locale: 'en' });

    expect(clearByRegexp).toHaveBeenCalledWith([/\/api\/navigation\/render(.*)/]);
  });

  it('updates one locale and deletes live items missing from the snapshot', async () => {
    snapshotFindOne.mockResolvedValue({
      id: 1,
      documentId: 'snap-1',
      locale: 'fr',
      name: 'Main',
      navigationDocumentId: 'nav-1',
      payload: {
        slug: 'main',
        visible: true,
        items: [
          {
            id: 1,
            documentId: 'keep',
            title: 'Keep',
            type: 'EXTERNAL',
            uiRouterKey: 'keep',
            menuAttached: true,
            order: 0,
            collapsed: false,
            updated: true,
          },
        ],
      },
    });
    navigationUpdate.mockResolvedValue({ id: 9, documentId: 'nav-1' });
    itemFindMany.mockResolvedValue([
      { documentId: 'keep', parent: null },
      { documentId: 'gone', parent: { documentId: 'keep' } },
    ]);
    itemUpdate.mockResolvedValue({ id: 1, documentId: 'keep' });

    await applyPublishedSnapshot({ strapi }, { documentId: 'snap-1', locale: 'fr' });

    expect(navigationUpdate).toHaveBeenCalledTimes(1);
    expect(navigationUpdate).toHaveBeenCalledWith({
      documentId: 'nav-1',
      locale: 'fr',
      data: { name: 'Main', slug: 'main', visible: true },
    });
    expect(itemUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: 'keep', locale: 'fr' })
    );
    expect(itemDelete).toHaveBeenCalledWith({ documentId: 'gone', locale: 'fr' });
    expect(itemCreate).not.toHaveBeenCalled();
  });

  it('writes the resolved related entry onto the item', async () => {
    const findById = jest.fn().mockResolvedValue({ id: 3, documentId: 'page-1', title: 'Page' });
    (getGenericRepository as jest.Mock).mockReturnValue({ findById });
    snapshotFindOne.mockResolvedValue({
      id: 1,
      documentId: 'snap-1',
      locale: 'en',
      name: 'Main',
      navigationDocumentId: 'nav-1',
      payload: {
        slug: 'main',
        visible: true,
        items: [
          {
            documentId: 'keep',
            title: 'Keep',
            type: 'INTERNAL',
            uiRouterKey: 'keep',
            menuAttached: true,
            order: 0,
            collapsed: false,
            related: { documentId: 'page-1', __type: 'api::page.page' },
          },
        ],
      },
    });
    navigationUpdate.mockResolvedValue({ id: 9, documentId: 'nav-1' });
    itemFindMany.mockResolvedValue([{ documentId: 'keep', parent: null }]);
    itemUpdate.mockResolvedValue({ id: 1, documentId: 'keep' });

    await applyPublishedSnapshot({ strapi }, { documentId: 'snap-1', locale: 'en' });

    expect(itemUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          related: expect.objectContaining({
            documentId: 'page-1',
            __type: 'api::page.page',
            title: 'Page',
          }),
        }),
      })
    );
  });

  it('writes nested child items under the saved parent', async () => {
    snapshotFindOne.mockResolvedValue({
      id: 1,
      documentId: 'snap-1',
      locale: 'en',
      name: 'Main',
      navigationDocumentId: null,
      payload: {
        visible: true,
        items: [
          {
            title: 'Parent',
            type: 'WRAPPER',
            uiRouterKey: 'parent',
            menuAttached: false,
            order: 0,
            collapsed: false,
            items: [
              {
                title: 'Child',
                type: 'EXTERNAL',
                uiRouterKey: 'child',
                menuAttached: false,
                order: 0,
                collapsed: false,
              },
            ],
          },
        ],
      },
    });
    navigationCreate.mockResolvedValue({ id: 9, documentId: 'nav-1' });
    itemCreate
      .mockResolvedValueOnce({ id: 4, documentId: 'item-parent' })
      .mockResolvedValueOnce({ id: 5, documentId: 'item-child' });

    await applyPublishedSnapshot({ strapi }, { documentId: 'snap-1', locale: 'en' });

    expect(itemCreate).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({ title: 'Child', parent: 4 }),
      })
    );
  });

  it('throws when the published snapshot is missing', async () => {
    snapshotFindOne.mockResolvedValue(null);

    await expect(
      applyPublishedSnapshot({ strapi }, { documentId: 'missing', locale: 'en' })
    ).rejects.toThrow(/was not found/);
  });
});

describe('hidePublishedNavigation', () => {
  it('sets visible to false and leaves items in place', async () => {
    const snapshotFindOne = jest.fn().mockResolvedValue({
      id: 1,
      documentId: 'snap-1',
      locale: 'en',
      name: 'Main',
      navigationDocumentId: 'nav-1',
    });
    const navigationUpdate = jest.fn().mockResolvedValue({ documentId: 'nav-1', visible: false });
    const itemDelete = jest.fn();
    const strapi = {
      documents: jest.fn((uid: string) => {
        if (uid === SNAPSHOT_UID) {
          return { findOne: snapshotFindOne };
        }

        if (uid === NAVIGATION_UID) {
          return {
            update: navigationUpdate,
            findOne: jest.fn().mockResolvedValue({ documentId: 'nav-1', locale: 'en' }),
          };
        }

        return { delete: itemDelete };
      }),
      plugin: jest.fn(),
    } as unknown as Core.Strapi;

    (getPluginService as jest.Mock).mockReturnValue({ emitEvent: jest.fn() });
    (getCacheStatus as jest.Mock).mockResolvedValue({ enabled: false, hasCachePlugin: false });

    await hidePublishedNavigation({ strapi }, { documentId: 'snap-1', locale: 'en' });

    expect(navigationUpdate).toHaveBeenCalledWith({
      documentId: 'nav-1',
      locale: 'en',
      data: { visible: false },
    });
    expect(itemDelete).not.toHaveBeenCalled();
  });

  it('leaves a locale with no live row unpublished', async () => {
    const navigationUpdate = jest.fn();
    const strapi = {
      documents: jest.fn((uid: string) => {
        if (uid === SNAPSHOT_UID) {
          return {
            findOne: jest.fn().mockResolvedValue({
              id: 1,
              documentId: 'snap-1',
              locale: 'fr',
              name: 'Main',
              navigationDocumentId: 'nav-1',
            }),
          };
        }

        return { findOne: jest.fn().mockResolvedValue(null), update: navigationUpdate };
      }),
      plugin: jest.fn(),
    } as unknown as Core.Strapi;

    await hidePublishedNavigation({ strapi }, { documentId: 'snap-1', locale: 'fr' });

    expect(navigationUpdate).not.toHaveBeenCalled();
  });

  it('does nothing when the snapshot has no live navigation id', async () => {
    const navigationUpdate = jest.fn();
    const strapi = {
      documents: jest.fn((uid: string) => {
        if (uid === SNAPSHOT_UID) {
          return {
            findOne: jest.fn().mockResolvedValue({
              id: 1,
              documentId: 'snap-1',
              locale: 'en',
              name: 'Main',
            }),
          };
        }

        return { update: navigationUpdate };
      }),
      plugin: jest.fn(),
    } as unknown as Core.Strapi;

    await hidePublishedNavigation({ strapi }, { documentId: 'snap-1', locale: 'en' });

    expect(navigationUpdate).not.toHaveBeenCalled();
  });
});
