import { Core } from '@strapi/strapi';

import { InvalidParamNavigationError } from '../../../src/app-errors';
import {
  discardSnapshotNavigation,
  publishSnapshotNavigation,
  transitionReleasesConfig,
} from '../../../src/services/releases/actions';
import { SNAPSHOT_UID } from '../../../src/services/releases/payload';
import { getPluginService } from '../../../src/utils';

jest.mock('../../../src/utils', () => ({
  ...jest.requireActual('../../../src/utils'),
  getPluginService: jest.fn(),
}));

const storeConfig = (contentReleases: boolean) => {
  (getPluginService as jest.Mock).mockReturnValue({
    getPluginStore: async () => ({
      get: async () => ({ contentReleases }),
    }),
    readLocale: async () => ({ defaultLocale: 'en', restLocale: [] }),
  });
};

const snapshot = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  documentId: 'snap',
  locale: 'en',
  name: 'Main',
  payload: { slug: 'main', visible: true, items: [] },
  ...overrides,
});

describe('transitionReleasesConfig', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    storeConfig(true);
  });

  it('persists immediately when the Content Releases plugin is missing', async () => {
    const persist = jest.fn();
    const strapi = { plugin: () => null } as unknown as Core.Strapi;

    await transitionReleasesConfig(
      { strapi },
      { previousEnabled: false, nextEnabled: true, persist }
    );

    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('backfills live navigations before persisting an enable', async () => {
    const persist = jest.fn();
    const create = jest.fn().mockResolvedValue({ id: 1, documentId: 'snap' });
    const publish = jest.fn();
    const strapi = {
      plugin: () => ({}),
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
              items: [],
            },
          ],
        };
      },
    } as unknown as Core.Strapi;

    await transitionReleasesConfig(
      { strapi },
      { previousEnabled: false, nextEnabled: true, persist }
    );

    expect(create).toHaveBeenCalled();
    expect(publish).toHaveBeenCalledWith({ documentId: 'snap', locale: 'en' });
    expect(persist).toHaveBeenCalledTimes(1);
    expect(create.mock.invocationCallOrder[0]).toBeLessThan(persist.mock.invocationCallOrder[0]);
  });

  it('publishes pending drafts before persisting a disable', async () => {
    const persist = jest.fn();
    const publish = jest.fn();
    const strapi = {
      plugin: () => ({}),
      db: {
        transaction: async (run: () => Promise<void>) => {
          await run();
        },
      },
      documents: () => ({
        findMany: async ({ status }: { status: string }) =>
          status === 'draft'
            ? [
                snapshot({ name: 'Draft' }),
                snapshot({ documentId: 'same', name: 'Same', payload: { items: [] } }),
                snapshot({
                  documentId: 'fresh',
                  name: 'Fresh',
                  payload: { items: [{ title: 'Home' }] },
                }),
              ]
            : [
                snapshot({ name: 'Published' }),
                snapshot({ documentId: 'same', name: 'Same', payload: { items: [] } }),
              ],
        publish,
      }),
    } as unknown as Core.Strapi;

    await transitionReleasesConfig(
      { strapi },
      { previousEnabled: true, nextEnabled: false, persist }
    );

    expect(publish).toHaveBeenCalledWith({ documentId: 'snap', locale: 'en' });
    expect(publish).toHaveBeenCalledWith({ documentId: 'fresh', locale: 'en' });
    expect(publish).not.toHaveBeenCalledWith({ documentId: 'same', locale: 'en' });
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('does not persist the disabled flag when a pending publish throws', async () => {
    const persist = jest.fn();
    const strapi = {
      plugin: () => ({}),
      db: {
        transaction: async (run: () => Promise<void>) => {
          await run();
        },
      },
      documents: () => ({
        findMany: async ({ status }: { status: string }) =>
          status === 'draft' ? [snapshot({ name: 'Draft' })] : [snapshot({ name: 'Published' })],
        publish: async () => {
          throw new Error('invalid');
        },
      }),
    } as unknown as Core.Strapi;

    await expect(
      transitionReleasesConfig({ strapi }, { previousEnabled: true, nextEnabled: false, persist })
    ).rejects.toThrow('invalid');
    expect(persist).not.toHaveBeenCalled();
  });

  it('only persists when the flag does not change', async () => {
    const persist = jest.fn();
    const findMany = jest.fn();
    const strapi = {
      plugin: () => ({}),
      documents: () => ({ findMany }),
    } as unknown as Core.Strapi;

    await transitionReleasesConfig(
      { strapi },
      { previousEnabled: true, nextEnabled: true, persist }
    );

    expect(findMany).not.toHaveBeenCalled();
    expect(persist).toHaveBeenCalledTimes(1);
  });
});

describe('publish and discard snapshot navigations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('refuses publish and discard when Content Releases are inactive', async () => {
    storeConfig(false);
    const strapi = { plugin: () => ({}) } as unknown as Core.Strapi;

    await expect(
      publishSnapshotNavigation({ strapi }, { documentId: 'snap', locale: 'en' })
    ).rejects.toBeInstanceOf(InvalidParamNavigationError);
    await expect(
      discardSnapshotNavigation({ strapi }, { documentId: 'snap', locale: 'en' })
    ).rejects.toBeInstanceOf(InvalidParamNavigationError);
  });

  it('publishes a draft and returns the published snapshot view', async () => {
    storeConfig(true);
    const publish = jest.fn();
    const strapi = {
      plugin: () => ({}),
      documents: () => ({
        publish,
        findOne: async ({ status }: { status: string }) =>
          snapshot({
            name: status === 'published' ? 'Published' : 'Published',
            payload: { slug: 'published', visible: true, items: [] },
          }),
      }),
    } as unknown as Core.Strapi;

    await expect(
      publishSnapshotNavigation({ strapi }, { documentId: 'snap', locale: 'en' })
    ).resolves.toEqual(
      expect.objectContaining({
        documentId: 'snap',
        name: 'Published',
        hasPublishedVersion: true,
      })
    );
    expect(publish).toHaveBeenCalledWith({ documentId: 'snap', locale: 'en' });
  });

  it('discards a draft back to the published snapshot', async () => {
    storeConfig(true);
    const discardDraft = jest.fn();
    const strapi = {
      plugin: () => ({}),
      documents: () => ({
        discardDraft,
        findOne: async () => snapshot({ name: 'Published' }),
      }),
    } as unknown as Core.Strapi;

    await expect(
      discardSnapshotNavigation({ strapi }, { documentId: 'snap', locale: 'en' })
    ).resolves.toEqual(expect.objectContaining({ name: 'Published', hasPublishedVersion: true }));
    expect(discardDraft).toHaveBeenCalledWith({ documentId: 'snap', locale: 'en' });
  });

  it('rejects a missing snapshot draft', async () => {
    storeConfig(true);
    const { readSnapshotNavigation } = await import('../../../src/services/releases/actions');
    const strapi = {
      plugin: () => ({}),
      documents: () => ({ findOne: async () => null }),
    } as unknown as Core.Strapi;

    await expect(
      readSnapshotNavigation({ strapi }, { documentId: 'missing', locale: 'en' })
    ).rejects.toThrow(/was not found/);
  });
});
