import { Core } from '@strapi/strapi';

import { InvalidParamNavigationError } from '../../../src/app-errors';
import { snapshotNavigationEditor } from '../../../src/services/admin/snapshot';
import {
  attachSnapshotToRelease,
  createReleaseForSnapshot,
  discardSnapshotNavigation,
  navigationReleasesActive,
  registerSnapshotMiddleware,
  backfillSnapshotsFromLive,
} from '../../../src/services/releases/actions';
import { SNAPSHOT_UID } from '../../../src/services/releases/payload';
import adminRoutes from '../../../src/routes/admin';

jest.mock('../../../src/utils', () => ({
  ...jest.requireActual('../../../src/utils'),
  getPluginService: jest.fn(),
}));

jest.mock('../../../src/services/releases/apply', () => ({
  applyPublishedSnapshot: jest.fn(),
  hidePublishedNavigation: jest.fn(),
  reportLiveNavigationChange: jest.fn(),
}));

import { getPluginService } from '../../../src/utils';
import {
  applyPublishedSnapshot,
  hidePublishedNavigation,
} from '../../../src/services/releases/apply';

const storeConfig = (contentReleases: boolean) => {
  (getPluginService as jest.Mock).mockReturnValue({
    getPluginStore: async () => ({
      get: async () => ({ contentReleases }),
    }),
    readLocale: async () => ({ defaultLocale: 'en', restLocale: [] }),
  });
};

describe('navigation releases actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('stays inactive when the plugin is missing or the flag is off', async () => {
    storeConfig(true);

    await expect(
      navigationReleasesActive({
        strapi: { plugin: () => null } as unknown as Core.Strapi,
      })
    ).resolves.toBe(false);

    storeConfig(false);

    await expect(
      navigationReleasesActive({
        strapi: { plugin: () => ({}) } as unknown as Core.Strapi,
      })
    ).resolves.toBe(false);

    storeConfig(true);

    await expect(
      navigationReleasesActive({
        strapi: { plugin: () => ({}) } as unknown as Core.Strapi,
      })
    ).resolves.toBe(true);
  });

  it('refuses discard before a published snapshot exists', async () => {
    storeConfig(true);
    const strapi = {
      plugin: () => ({}),
      documents: () => ({ findOne: async () => null }),
    } as unknown as Core.Strapi;

    await expect(
      discardSnapshotNavigation({ strapi }, { documentId: 'snap', locale: 'en' })
    ).rejects.toBeInstanceOf(InvalidParamNavigationError);
  });

  it('saves a draft without publishing or writing the live navigation', async () => {
    storeConfig(true);
    const update = jest
      .fn()
      .mockResolvedValue({ id: 1, documentId: 'snap', locale: 'en', name: 'Main' });
    const publish = jest.fn();
    const navigationUpdate = jest.fn();
    const strapi = {
      documents: (uid: string) => {
        if (uid === SNAPSHOT_UID) {
          return {
            findOne: async ({ status }: { status?: string }) =>
              status === 'published'
                ? null
                : {
                    id: 1,
                    documentId: 'snap',
                    locale: 'en',
                    name: 'Old',
                    payload: { slug: 'old', visible: true, items: [] },
                  },
            update,
            publish,
          };
        }

        return { update: navigationUpdate };
      },
    } as unknown as Core.Strapi;

    await snapshotNavigationEditor({ strapi }).put({
      auditLog: { emit: jest.fn() },
      payload: { id: 1, documentId: 'snap', locale: 'en', name: 'Main', items: [] },
    });

    expect(update).toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    expect(navigationUpdate).not.toHaveBeenCalled();
  });

  it('creates a draft navigation and does not publish it', async () => {
    storeConfig(true);
    const publish = jest.fn();
    const create = jest.fn().mockResolvedValue({ id: 1, documentId: 'snap', name: 'Main' });
    const strapi = {
      documents: () => ({ create, update: jest.fn(), publish }),
    } as unknown as Core.Strapi;

    await snapshotNavigationEditor({ strapi }).post({
      auditLog: { emit: jest.fn() },
      payload: { name: 'Main', visible: true },
    });

    expect(create).toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
  });

  it('returns a parsed snapshot view after create', async () => {
    storeConfig(true);
    const strapi = {
      documents: () => ({
        create: jest.fn().mockResolvedValue({ id: 1, documentId: 'snap', name: 'Main' }),
        update: jest.fn(),
        publish: jest.fn(),
      }),
    } as unknown as Core.Strapi;

    await expect(
      snapshotNavigationEditor({ strapi }).post({
        auditLog: { emit: jest.fn() },
        payload: { name: 'Main', visible: true },
      })
    ).resolves.toEqual({
      id: 1,
      documentId: 'snap',
      name: 'Main',
      slug: 'main',
      locale: 'en',
      visible: true,
      items: [],
      hasPublishedVersion: false,
    });
  });

  it('copies a locale onto a new item identity and refuses a target that already has items', async () => {
    storeConfig(true);
    const update = jest.fn();
    const strapi = {
      documents: () => ({
        findOne: async ({ locale }: { locale: string }) =>
          locale === 'en'
            ? {
                id: 1,
                documentId: 'snap',
                locale: 'en',
                name: 'Main',
                payload: {
                  slug: 'main',
                  visible: true,
                  items: [{ documentId: 'item-en', title: 'Home' }],
                },
              }
            : {
                id: 2,
                documentId: 'snap',
                locale: 'fr',
                name: 'Main',
                payload: { slug: 'main', visible: true, items: [] },
              },
        update,
      }),
    } as unknown as Core.Strapi;

    await snapshotNavigationEditor({ strapi }).fillFromOtherLocale({
      auditLog: { emit: jest.fn() },
      documentId: 'snap',
      source: 'en',
      target: 'fr',
    });

    const writtenItems = update.mock.calls[0][0].data.payload.items;

    expect(writtenItems[0].documentId).toEqual(expect.any(String));
    expect(writtenItems[0].documentId).not.toBe('item-en');

    const occupied = {
      documents: () => ({
        findOne: async () => ({
          id: 2,
          documentId: 'snap',
          locale: 'fr',
          name: 'Main',
          payload: { items: [{ title: 'Already' }] },
        }),
      }),
    } as unknown as Core.Strapi;

    await expect(
      snapshotNavigationEditor({ strapi: occupied }).fillFromOtherLocale({
        auditLog: { emit: jest.fn() },
        documentId: 'snap',
        source: 'en',
        target: 'fr',
      })
    ).rejects.toThrow(/non-empty/);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('deletes the live menu and the snapshot in one transaction', async () => {
    const snapshotDelete = jest.fn();
    const navigationDelete = jest.fn();
    const itemDelete = jest.fn();
    const transaction = jest.fn(async (run: () => Promise<void>) => {
      await run();
    });
    let open = false;
    transaction.mockImplementation(async (run: () => Promise<void>) => {
      open = true;
      try {
        await run();
      } finally {
        open = false;
      }
    });
    navigationDelete.mockImplementation(async () => {
      expect(open).toBe(true);
    });
    itemDelete.mockImplementation(async () => {
      expect(open).toBe(true);
    });
    snapshotDelete.mockImplementation(async () => {
      expect(open).toBe(true);
    });
    const strapi = {
      db: { transaction },
      plugin: () => null,
      documents: (uid: string) => {
        if (uid === SNAPSHOT_UID) {
          return {
            findMany: async () => [
              {
                id: 1,
                documentId: 'snap',
                locale: 'en',
                name: 'Main',
                navigationDocumentId: 'nav-1',
              },
            ],
            delete: snapshotDelete,
          };
        }

        if (uid.endsWith('navigation-item')) {
          return { findMany: async () => [{ documentId: 'item-1' }], delete: itemDelete };
        }

        return { findMany: async () => [{ id: 9 }], delete: navigationDelete };
      },
    } as unknown as Core.Strapi;

    await snapshotNavigationEditor({ strapi }).delete({
      auditLog: { emit: jest.fn() },
      documentId: 'snap',
    });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(navigationDelete).toHaveBeenCalledWith({ documentId: 'nav-1', locale: '*' });
    expect(itemDelete).toHaveBeenCalledWith({ documentId: 'item-1' });
    expect(snapshotDelete).toHaveBeenCalledWith({ documentId: 'snap', locale: '*' });
  });

  it('attaches to an existing release and does not create one', async () => {
    storeConfig(true);
    const create = jest.fn();
    const actionCreate = jest.fn();
    const updateReleaseStatus = jest.fn();
    const strapi = {
      plugin: () => ({
        service: (name: string) =>
          name === 'release' ? { create, updateReleaseStatus } : { create: actionCreate },
      }),
    } as unknown as Core.Strapi;

    await attachSnapshotToRelease({ strapi }, { documentId: 'snap', locale: 'en', releaseId: 4 });

    expect(create).not.toHaveBeenCalled();
    expect(actionCreate).toHaveBeenCalledWith(4, {
      type: 'publish',
      contentType: SNAPSHOT_UID,
      entryDocumentId: 'snap',
      locale: 'en',
    });
    expect(updateReleaseStatus).toHaveBeenCalledWith(4);
  });

  it('creates a release through the Content Releases service', async () => {
    storeConfig(true);
    const create = jest.fn().mockResolvedValue({ id: 8 });
    const actionCreate = jest.fn();
    let open = false;
    const strapi = {
      plugin: () => ({
        service: (name: string) =>
          name === 'release'
            ? { create, updateReleaseStatus: jest.fn() }
            : { create: actionCreate },
      }),
      contentType: () => ({ attributes: {} }),
      db: {
        transaction: async (run: () => Promise<unknown>) => {
          open = true;
          try {
            return await run();
          } finally {
            open = false;
          }
        },
      },
    } as unknown as Core.Strapi;

    create.mockImplementation(async () => {
      expect(open).toBe(true);
      return { id: 8 };
    });
    actionCreate.mockImplementation(async () => {
      expect(open).toBe(true);
    });

    await createReleaseForSnapshot(
      { strapi },
      { documentId: 'snap', locale: 'en', name: 'Launch', user: { id: 1 } }
    );

    expect(create).toHaveBeenCalledWith({ name: 'Launch' }, { user: { id: 1 } });
    expect(actionCreate).toHaveBeenCalledWith(
      8,
      expect.objectContaining({ entryDocumentId: 'snap' })
    );
  });

  it('seeds a live locale that has no snapshot', async () => {
    const publish = jest.fn();
    const create = jest.fn().mockResolvedValue({ id: 1, documentId: 'snap' });
    const strapi = {
      db: { transaction: async (run: () => Promise<unknown>) => run() },
      documents: (uid: string) => {
        if (uid === SNAPSHOT_UID) {
          return { findMany: async () => [], create, update: jest.fn(), publish };
        }

        return {
          findMany: async () => [
            {
              documentId: 'nav',
              locale: 'en',
              name: 'Main',
              slug: 'main',
              visible: true,
              items: [
                {
                  documentId: 'item-1',
                  title: 'Home',
                  related: [{ documentId: 'page-1', __type: 'api::page.page', title: 'Page' }],
                  audience: [{ id: 1, documentId: 'aud', name: 'All', key: 'all' }],
                },
              ],
            },
          ],
        };
      },
    } as unknown as Core.Strapi;

    await backfillSnapshotsFromLive({ strapi });

    expect(create).toHaveBeenCalled();
    expect(create.mock.calls[0][0].data.payload.items[0].related).toEqual(
      expect.objectContaining({ documentId: 'page-1', __type: 'api::page.page' })
    );
    expect(create.mock.calls[0][0].data.payload.items[0].audience).toEqual([
      expect.objectContaining({ key: 'all' }),
    ]);
    expect(publish).toHaveBeenCalledWith({ documentId: 'snap', locale: 'en' });
  });

  it('does not apply a snapshot publish while the flag is off', async () => {
    storeConfig(false);
    const next = jest.fn().mockResolvedValue('published');
    const use = jest.fn((middleware) => middleware);
    const strapi = {
      plugin: () => ({}),
      documents: { use },
      db: { transaction: jest.fn() },
    } as unknown as Core.Strapi;

    registerSnapshotMiddleware({ strapi });
    const middleware = use.mock.calls[0][0];
    const result = await middleware(
      { uid: SNAPSHOT_UID, action: 'publish', params: { documentId: 'snap', locale: 'en' } },
      next
    );

    expect(result).toBe('published');
    expect(applyPublishedSnapshot).not.toHaveBeenCalled();
    expect(strapi.db.transaction).not.toHaveBeenCalled();
  });

  it('applies a snapshot publish inside the transaction and reports the live id after commit', async () => {
    storeConfig(true);
    const { reportLiveNavigationChange } = jest.requireMock('../../../src/services/releases/apply');
    let open = false;
    const onCommit = jest.fn();
    const transaction = jest.fn(
      async (run: (hooks: { onCommit: typeof onCommit }) => Promise<unknown>) => {
        open = true;
        try {
          return await run({ onCommit });
        } finally {
          open = false;
        }
      }
    );
    (applyPublishedSnapshot as jest.Mock).mockImplementation(async () => {
      expect(open).toBe(true);
      expect(reportLiveNavigationChange).not.toHaveBeenCalled();
      return { documentId: 'nav-1', locale: 'en' };
    });
    const next = jest.fn().mockResolvedValue('published');
    const use = jest.fn((middleware) => middleware);
    const strapi = {
      plugin: () => ({}),
      documents: { use },
      db: { transaction },
    } as unknown as Core.Strapi;

    registerSnapshotMiddleware({ strapi });
    await use.mock.calls[0][0](
      { uid: SNAPSHOT_UID, action: 'publish', params: { documentId: 'snap', locale: 'en' } },
      next
    );

    expect(applyPublishedSnapshot).toHaveBeenCalledWith(
      { strapi },
      { documentId: 'snap', locale: 'en' },
      { reportLiveChange: false }
    );
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(reportLiveNavigationChange).not.toHaveBeenCalled();
    await onCommit.mock.calls[0][0]();
    expect(reportLiveNavigationChange).toHaveBeenCalledWith(
      { strapi },
      { documentId: 'nav-1', locale: 'en' }
    );
  });

  it('hides every locale when a snapshot is unpublished with locale *', async () => {
    storeConfig(true);
    (hidePublishedNavigation as jest.Mock).mockResolvedValue({ documentId: 'nav-1', locale: 'en' });
    const next = jest.fn().mockResolvedValue('unpublished');
    const use = jest.fn((middleware) => middleware);
    const documents = Object.assign(
      jest.fn((uid: string) => {
        if (uid === SNAPSHOT_UID) {
          return {
            findMany: async () => [
              { id: 1, documentId: 'snap', locale: 'en', name: 'Main' },
              { id: 2, documentId: 'snap', locale: 'fr', name: 'Main' },
            ],
          };
        }

        return {};
      }),
      { use }
    );
    const strapi = {
      plugin: () => ({}),
      documents,
      db: {
        transaction: async (run: (hooks: { onCommit: () => void }) => Promise<unknown>) =>
          run({ onCommit: jest.fn() }),
      },
    } as unknown as Core.Strapi;

    registerSnapshotMiddleware({ strapi });
    await use.mock.calls[0][0](
      { uid: SNAPSHOT_UID, action: 'unpublish', params: { documentId: 'snap', locale: '*' } },
      next
    );

    expect(hidePublishedNavigation).toHaveBeenCalledWith(
      { strapi },
      { documentId: 'snap', locale: 'en' },
      { reportLiveChange: false }
    );
    expect(hidePublishedNavigation).toHaveBeenCalledWith(
      { strapi },
      { documentId: 'snap', locale: 'fr' },
      { reportLiveChange: false }
    );
  });

  it('applies each locale from a locale array and skips apply when documentId is missing', async () => {
    storeConfig(true);
    (applyPublishedSnapshot as jest.Mock).mockResolvedValue({ documentId: 'nav-1', locale: 'en' });
    const next = jest.fn().mockResolvedValue('published');
    const use = jest.fn((middleware) => middleware);
    const strapi = {
      plugin: () => ({}),
      documents: { use },
      db: {
        transaction: async (run: (hooks: { onCommit: () => void }) => Promise<unknown>) =>
          run({ onCommit: jest.fn() }),
      },
    } as unknown as Core.Strapi;

    registerSnapshotMiddleware({ strapi });
    const middleware = use.mock.calls[0][0];

    await middleware(
      {
        uid: SNAPSHOT_UID,
        action: 'publish',
        params: { documentId: 'snap', locale: ['en', 'fr'] },
      },
      next
    );
    await middleware({ uid: SNAPSHOT_UID, action: 'publish', params: { locale: 'en' } }, next);
    await middleware(
      { uid: 'plugin::navigation.navigation', action: 'publish', params: { documentId: 'nav' } },
      next
    );

    expect(applyPublishedSnapshot).toHaveBeenCalledWith(
      { strapi },
      { documentId: 'snap', locale: 'en' },
      { reportLiveChange: false }
    );
    expect(applyPublishedSnapshot).toHaveBeenCalledWith(
      { strapi },
      { documentId: 'snap', locale: 'fr' },
      { reportLiveChange: false }
    );
    expect(applyPublishedSnapshot).toHaveBeenCalledTimes(2);
  });
});

describe('release routes', () => {
  const route = (path: string, method: string) =>
    adminRoutes.routes.find((entry) => entry.path === path && entry.method === method);

  const actions = (path: string, method: string) => {
    const policy = route(path, method)?.config.policies[0];

    if (!policy || typeof policy === 'string') {
      return [];
    }

    return policy.config.actions;
  };

  it('requires create permission only on the create route', () => {
    expect(actions('/releases', 'POST')).toEqual(
      expect.arrayContaining([
        'plugin::content-releases.create',
        'plugin::content-releases.create-action',
      ])
    );
    expect(actions('/releases/actions', 'POST')).not.toContain('plugin::content-releases.create');
    expect(actions('/releases/actions', 'POST')).toEqual(
      expect.arrayContaining(['plugin::content-releases.create-action'])
    );
  });
});
