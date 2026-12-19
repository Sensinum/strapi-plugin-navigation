import { Core } from '@strapi/strapi';

import { FillNavigationError, InvalidParamNavigationError } from '../../../src/app-errors';
import { snapshotNavigationEditor } from '../../../src/services/admin/snapshot';
import { SNAPSHOT_UID } from '../../../src/services/releases/payload';
import { getPluginService } from '../../../src/utils';

jest.mock('../../../src/utils', () => ({
  ...jest.requireActual('../../../src/utils'),
  getPluginService: jest.fn(),
}));

jest.mock('../../../src/services/releases/apply', () => ({
  reportLiveNavigationChange: jest.fn(),
}));

const snapshot = (overrides: Record<string, unknown> = {}) => ({
  id: 1,
  documentId: 'snap',
  locale: 'en',
  name: 'Main',
  payload: { slug: 'main', visible: true, items: [] },
  ...overrides,
});

describe('snapshotNavigationEditor', () => {
  const auditLog = { emit: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    (getPluginService as jest.Mock).mockReturnValue({
      readLocale: async () => ({ defaultLocale: 'en', restLocale: ['fr'] }),
    });
  });

  it('lists draft snapshots and marks locales that already have a published version', async () => {
    const strapi = {
      documents: () => ({
        findMany: async ({ status }: { status: string }) =>
          status === 'published'
            ? [snapshot()]
            : [snapshot(), snapshot({ id: 2, locale: 'fr', documentId: 'snap' })],
      }),
    } as unknown as Core.Strapi;

    await expect(snapshotNavigationEditor({ strapi }).get({})).resolves.toEqual([
      expect.objectContaining({ locale: 'en', hasPublishedVersion: true }),
      expect.objectContaining({ locale: 'fr', hasPublishedVersion: false }),
    ]);
  });

  it('creates a draft for the default locale and seeds each extra locale', async () => {
    const update = jest.fn();
    const strapi = {
      documents: () => ({
        create: jest.fn().mockResolvedValue({ id: 1, documentId: 'snap', name: 'Main' }),
        update,
      }),
    } as unknown as Core.Strapi;

    await snapshotNavigationEditor({ strapi }).post({
      auditLog,
      payload: { name: 'Main', visible: true },
    });

    expect(update).toHaveBeenCalledWith({
      documentId: 'snap',
      locale: 'fr',
      data: expect.objectContaining({ name: 'Main' }),
    });
  });

  it('rejects an update when the draft snapshot is missing', async () => {
    const strapi = {
      documents: () => ({ findOne: async () => null }),
    } as unknown as Core.Strapi;

    await expect(
      snapshotNavigationEditor({ strapi }).put({
        auditLog,
        payload: { id: 1, documentId: 'missing', items: [] },
      })
    ).rejects.toBeInstanceOf(InvalidParamNavigationError);
  });

  it('keeps current items and slug when an update omits them', async () => {
    const update = jest.fn().mockResolvedValue(snapshot());
    const strapi = {
      documents: () => ({
        findOne: async ({ status }: { status?: string }) =>
          status === 'published'
            ? null
            : snapshot({
                payload: {
                  slug: 'kept-slug',
                  visible: true,
                  items: [{ documentId: 'item-1', title: 'Home' }],
                },
              }),
        update,
      }),
    } as unknown as Core.Strapi;

    await snapshotNavigationEditor({ strapi }).put({
      auditLog,
      payload: { id: 1, documentId: 'snap', locale: 'en' },
    });

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          payload: expect.objectContaining({
            slug: 'kept-slug',
            items: [expect.objectContaining({ documentId: 'item-1', title: 'Home' })],
          }),
        }),
      })
    );
  });

  it('seeds empty drafts when a new locale is added', async () => {
    const update = jest.fn();
    const strapi = {
      documents: () => ({
        findMany: async () => [snapshot({ navigationDocumentId: 'nav-1' })],
        update,
      }),
    } as unknown as Core.Strapi;

    await snapshotNavigationEditor({ strapi }).refreshNavigationLocale('de');

    expect(update).toHaveBeenCalledWith({
      documentId: 'snap',
      locale: 'de',
      data: expect.objectContaining({
        navigationDocumentId: 'nav-1',
        payload: expect.objectContaining({ items: [] }),
      }),
    });
  });

  it('refuses to copy from an empty source locale', async () => {
    const strapi = {
      documents: () => ({
        findOne: async ({ locale }: { locale: string }) =>
          snapshot({
            locale,
            payload: { slug: 'main', visible: true, items: [] },
          }),
      }),
    } as unknown as Core.Strapi;

    await expect(
      snapshotNavigationEditor({ strapi }).fillFromOtherLocale({
        auditLog,
        documentId: 'snap',
        source: 'en',
        target: 'fr',
      })
    ).rejects.toBeInstanceOf(FillNavigationError);
  });

  it('deletes only the snapshot when no live navigation was published', async () => {
    const snapshotDelete = jest.fn();
    const navigationDelete = jest.fn();
    const strapi = {
      db: { transaction: async (run: () => Promise<void>) => run() },
      documents: (uid: string) => {
        if (uid === SNAPSHOT_UID) {
          return {
            findMany: async () => [snapshot()],
            delete: snapshotDelete,
          };
        }

        return { delete: navigationDelete, findMany: async () => [] };
      },
    } as unknown as Core.Strapi;

    await snapshotNavigationEditor({ strapi }).delete({ auditLog, documentId: 'snap' });

    expect(snapshotDelete).toHaveBeenCalledWith({ documentId: 'snap', locale: '*' });
    expect(navigationDelete).not.toHaveBeenCalled();
  });
});
