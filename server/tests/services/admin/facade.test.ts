import { Core } from '@strapi/strapi';

import adminService from '../../../src/services/admin/admin';
import { selectNavigationEditor } from '../../../src/services/admin/editor';
import {
  getAudienceRepository,
  getGenericRepository,
  getNavigationRepository,
} from '../../../src/repositories';
import {
  attachSnapshotToRelease,
  createReleaseForSnapshot,
  discardSnapshotNavigation,
  listPlannedReleases,
  publishSnapshotNavigation,
  transitionReleasesConfig,
} from '../../../src/services/releases';
import { getPluginService } from '../../../src/utils';
import { getCacheStatus } from '../../../src/services/admin/utils';

jest.mock('../../../src/services/admin/editor', () => ({
  selectNavigationEditor: jest.fn(),
}));

jest.mock('../../../src/services/releases', () => ({
  ...jest.requireActual('../../../src/services/releases'),
  attachSnapshotToRelease: jest.fn(),
  createReleaseForSnapshot: jest.fn(),
  discardSnapshotNavigation: jest.fn(),
  listPlannedReleases: jest.fn(),
  publishSnapshotNavigation: jest.fn(),
  transitionReleasesConfig: jest.fn(),
  contentReleasesAvailable: jest.fn(() => true),
}));

jest.mock('../../../src/utils', () => ({
  ...jest.requireActual('../../../src/utils'),
  getPluginService: jest.fn(),
}));

jest.mock('../../../src/services/admin/utils', () => ({
  ...jest.requireActual('../../../src/services/admin/utils'),
  getCacheStatus: jest.fn(),
}));

jest.mock('../../../src/repositories', () => ({
  getAudienceRepository: jest.fn(),
  getGenericRepository: jest.fn(),
  getNavigationRepository: jest.fn(),
}));

const validConfig = {
  additionalFields: [],
  allowedLevels: 2,
  cascadeMenuAttached: false,
  contentTypes: [],
  contentTypesNameFields: {},
  contentTypesPopulate: {},
  gql: { navigationItemRelated: [] },
  pathDefaultFields: {},
  preferCustomContentTypes: false,
  contentReleases: true,
};

describe('admin facade', () => {
  const context = {
    strapi: {
      plugin: jest.fn(() => null),
      contentType: jest.fn(() => ({ attributes: { releaseCondition: {} } })),
      contentTypes: {},
    } as unknown as Core.Strapi,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (getCacheStatus as jest.Mock).mockResolvedValue({ enabled: false, hasCachePlugin: false });
  });

  it('returns Content Releases flags from config', async () => {
    (getPluginService as jest.Mock).mockReturnValue({
      getPluginStore: async () => ({
        get: async () => validConfig,
      }),
    });

    await expect(adminService(context).config({})).resolves.toEqual(
      expect.objectContaining({
        contentReleases: true,
        contentReleasesAvailable: true,
        contentReleasesHasCondition: true,
      })
    );
  });

  it('runs the releases config transition before saving settings', async () => {
    const set = jest.fn();
    (getPluginService as jest.Mock).mockReturnValue({
      getPluginStore: async () => ({
        get: async () => ({ ...validConfig, contentReleases: false }),
        set,
      }),
      pruneCustomFields: jest.fn(),
    });
    (transitionReleasesConfig as jest.Mock).mockImplementation(async (_context, { persist }) => {
      await persist();
    });

    await adminService(context).updateConfig({
      config: { ...validConfig, contentReleases: true },
    });

    expect(transitionReleasesConfig).toHaveBeenCalledWith(
      context,
      expect.objectContaining({
        previousEnabled: false,
        nextEnabled: true,
      })
    );
    expect(set).toHaveBeenCalled();
  });

  it('forwards release actions to the snapshot release helpers', async () => {
    const service = adminService(context);
    const publishInput = { documentId: 'snap', locale: 'en' };

    await service.publish(publishInput);
    await service.discard(publishInput);
    await service.listReleases();
    await service.attachToRelease({ ...publishInput, releaseId: 4 });
    await service.createRelease({
      ...publishInput,
      name: 'Launch',
      user: { id: 1 },
    });

    expect(publishSnapshotNavigation).toHaveBeenCalledWith(context, publishInput);
    expect(discardSnapshotNavigation).toHaveBeenCalledWith(context, publishInput);
    expect(listPlannedReleases).toHaveBeenCalledWith(context);
    expect(attachSnapshotToRelease).toHaveBeenCalled();
    expect(createReleaseForSnapshot).toHaveBeenCalled();
  });

  it('forwards remaining CRUD calls to the selected editor', async () => {
    const editor = {
      getById: jest.fn().mockResolvedValue({ documentId: 'nav-1' }),
      post: jest.fn().mockResolvedValue({ documentId: 'nav-1' }),
      delete: jest.fn(),
      refreshNavigationLocale: jest.fn(),
      fillFromOtherLocale: jest.fn().mockResolvedValue({ documentId: 'nav-1' }),
    };
    (selectNavigationEditor as jest.Mock).mockResolvedValue(editor);
    const service = adminService(context);

    await service.getById({ documentId: 'nav-1' });
    await service.post({ auditLog: { emit: jest.fn() }, payload: { name: 'Main', visible: true } });
    await service.delete({ auditLog: { emit: jest.fn() }, documentId: 'nav-1' });
    await service.refreshNavigationLocale('de');
    await service.fillFromOtherLocale({
      auditLog: { emit: jest.fn() },
      documentId: 'nav-1',
      source: 'en',
      target: 'fr',
    });

    expect(editor.getById).toHaveBeenCalled();
    expect(editor.post).toHaveBeenCalled();
    expect(editor.delete).toHaveBeenCalled();
    expect(editor.refreshNavigationLocale).toHaveBeenCalledWith('de');
    expect(editor.fillFromOtherLocale).toHaveBeenCalled();
  });

  it('returns settings-page config with audience, content types, and disabled custom fields', async () => {
    const pageType = {
      kind: 'collectionType',
      collectionName: 'pages',
      info: {
        singularName: 'page',
        pluralName: 'pages',
        displayName: 'Page',
        description: 'Pages',
      },
      options: { draftAndPublish: true },
      attributes: {},
      uid: 'api::page.page',
      apiName: 'page',
      modelName: 'page',
      associations: [{ model: 'navigationitem', alias: 'related' }],
    };
    const homepageType = {
      kind: 'singleType',
      collectionName: 'homepage',
      info: { singularName: 'homepage', pluralName: 'homepages', displayName: 'Homepage' },
      options: { draftAndPublish: true },
      attributes: {},
      uid: 'api::homepage.homepage',
      apiName: 'homepage',
      modelName: 'homepage',
    };
    const footerType = {
      kind: 'singleType',
      collectionName: 'footer',
      info: { singularName: 'footer', pluralName: 'footers', displayName: 'Footer' },
      options: { draftAndPublish: false },
      attributes: {},
      uid: 'api::footer.footer',
      apiName: 'footer',
      modelName: 'footer',
    };
    const blogPostType = {
      kind: 'collectionType',
      collectionName: 'blog_posts',
      info: { singularName: 'blog-post', pluralName: 'blog-posts', displayName: 'Blog post' },
      options: { draftAndPublish: true },
      attributes: {},
      uid: 'api::blog-post.blog-post',
      apiName: 'blog-post',
      modelName: 'blog-post',
    };
    const contextWithTypes = {
      strapi: {
        plugin: jest.fn((name: string) =>
          name === 'graphql' ? { service: () => ({ naming: { getTypeName: () => 'Page' } }) } : null
        ),
        contentType: jest.fn(() => ({ attributes: {} })),
        contentTypes: {
          'api::page.page': pageType,
          'api::homepage.homepage': homepageType,
          'api::footer.footer': footerType,
          'api::blog-post.blog-post': blogPostType,
        },
        api: {
          page: { config: { routes: [{ handler: 'page.find', path: '/pages' }] } },
        },
      } as unknown as Core.Strapi,
    };
    (global as unknown as { strapi: Core.Strapi }).strapi = contextWithTypes.strapi;
    (getAudienceRepository as jest.Mock).mockReturnValue({
      find: jest.fn().mockResolvedValue([{ id: 1, name: 'All', key: 'all' }]),
    });
    (getGenericRepository as jest.Mock).mockImplementation((_context, uid: string) => ({
      count: jest.fn().mockResolvedValue(uid === 'api::homepage.homepage' ? 1 : 0),
    }));
    (getPluginService as jest.Mock).mockReturnValue({
      getPluginStore: async () => ({
        get: async () => ({
          ...validConfig,
          additionalFields: [
            'audience',
            { name: 'theme', label: 'Theme', type: 'string', enabled: false },
          ],
          contentTypes: [
            'api::page.page',
            'api::homepage.homepage',
            'api::footer.footer',
            'api::blog-post.blog-post',
            'plugin::navigation.navigation',
          ],
        }),
      }),
    });

    const settingsConfig = await adminService(contextWithTypes).config({ viaSettingsPage: true });
    const publicConfig = await adminService(contextWithTypes).config({ viaSettingsPage: false });

    expect(settingsConfig).toEqual(
      expect.objectContaining({
        availableAudience: [{ id: 1, name: 'All', key: 'all' }],
      })
    );
    expect(settingsConfig.contentTypes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          uid: 'api::page.page',
          relatedField: 'related',
          gqlTypeName: 'Page',
        }),
        expect.objectContaining({ uid: 'api::homepage.homepage', isSingle: true }),
        expect.objectContaining({ uid: 'api::blog-post.blog-post', contentTypeName: 'BlogPost' }),
      ])
    );
    expect(settingsConfig.additionalFields).toHaveLength(2);
    expect(publicConfig.additionalFields).toEqual(['audience']);
    expect(publicConfig.isGQLPluginEnabled).toBeUndefined();
  });

  it('restarts the Strapi process and restores default config', async () => {
    const reload = Object.assign(jest.fn(), { isWatching: true });
    const deleteConfig = jest.fn();
    const setDefaultConfig = jest.fn();
    const restartContext = {
      strapi: { reload } as unknown as Core.Strapi,
    };
    (getPluginService as jest.Mock).mockReturnValue({
      getPluginStore: async () => ({ delete: deleteConfig }),
      setDefaultConfig,
    });

    await adminService(restartContext).restart();
    await new Promise((resolve) => setImmediate(resolve));
    await adminService(restartContext).restoreConfig();
    await adminService(restartContext).refreshNavigationLocale();

    expect(reload.isWatching).toBe(false);
    expect(reload).toHaveBeenCalled();
    expect(deleteConfig).toHaveBeenCalledWith({ key: 'config' });
    expect(setDefaultConfig).toHaveBeenCalled();
    expect(selectNavigationEditor).not.toHaveBeenCalled();
  });

  it('prunes custom fields removed from config', async () => {
    const pruneCustomFields = jest.fn();
    (getPluginService as jest.Mock).mockReturnValue({
      getPluginStore: async () => ({
        get: async () => ({
          ...validConfig,
          additionalFields: [
            'audience',
            { name: 'theme', label: 'Theme', type: 'string', enabled: true },
          ],
        }),
        set: jest.fn(),
      }),
      pruneCustomFields,
    });
    (transitionReleasesConfig as jest.Mock).mockImplementation(async (_context, { persist }) => {
      await persist();
    });

    await adminService(context).updateConfig({
      config: { ...validConfig, additionalFields: [] },
    });

    expect(pruneCustomFields).toHaveBeenCalledWith({
      removedFields: [expect.objectContaining({ name: 'theme' })],
    });
  });

  it('reads a nested navigation item from another locale path', async () => {
    const item = {
      path: '/about',
      type: 'INTERNAL',
      uiRouterKey: 'about',
      title: 'About',
      externalPath: null,
      items: [
        {
          path: '/about/team',
          type: 'INTERNAL',
          uiRouterKey: 'team',
          title: 'Team',
          externalPath: null,
        },
      ],
    };
    (selectNavigationEditor as jest.Mock).mockResolvedValue({
      getById: jest.fn().mockResolvedValue({ items: [item] }),
    });

    await expect(
      adminService(context).readNavigationItemFromLocale({
        path: '0.0',
        source: 'nav-en',
        target: 'nav-fr',
      })
    ).resolves.toEqual(
      expect.objectContaining({
        title: 'Team',
        path: '/about/team',
      })
    );
  });

  it('rejects a locale item read when the navigation or item is missing', async () => {
    (selectNavigationEditor as jest.Mock).mockResolvedValue({
      getById: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ items: [] }),
    });

    await expect(
      adminService(context).readNavigationItemFromLocale({
        path: '0',
        source: 'missing',
        target: 'nav-fr',
      })
    ).rejects.toThrow(/source navigation/);

    (selectNavigationEditor as jest.Mock).mockResolvedValue({
      getById: jest.fn().mockResolvedValue({ items: [] }),
    });

    await expect(
      adminService(context).readNavigationItemFromLocale({
        path: '0',
        source: 'nav-en',
        target: 'nav-fr',
      })
    ).rejects.toThrow(/navigation item/);

    (selectNavigationEditor as jest.Mock).mockResolvedValue({
      getById: jest.fn().mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce(null),
    });

    await expect(
      adminService(context).readNavigationItemFromLocale({
        path: '0',
        source: 'nav-en',
        target: 'missing',
      })
    ).rejects.toThrow(/target navigation/);
  });

  it('returns published content-type items and an empty list when lookup fails', async () => {
    const findMany = jest.fn().mockResolvedValue([{ documentId: 'page-1' }]);
    (getGenericRepository as jest.Mock).mockReturnValue({ findMany });
    (getPluginService as jest.Mock).mockReturnValue({
      getPluginStore: async () => ({
        get: async () => ({
          ...validConfig,
          contentTypesPopulate: { 'api::page.page': ['localizations'] },
        }),
      }),
    });
    const itemsContext = {
      strapi: {
        contentTypes: {
          'api::page.page': { options: { draftAndPublish: true } },
        },
      } as unknown as Core.Strapi,
    };
    (global as unknown as { strapi: Core.Strapi }).strapi = itemsContext.strapi;

    await expect(
      adminService(itemsContext).getContentTypeItems({
        uid: 'api::page.page',
        query: { locale: 'en' },
      })
    ).resolves.toEqual([{ documentId: 'page-1' }]);
    expect(findMany).toHaveBeenCalledWith(
      { publishedAt: { $notNull: true } },
      ['localizations'],
      'published',
      'en'
    );

    findMany.mockRejectedValue(new Error('boom'));
    await expect(
      adminService(itemsContext).getContentTypeItems({
        uid: 'api::page.page',
        query: {},
      })
    ).resolves.toEqual([]);
  });

  it('purges render cache for one navigation, its locales, and every navigation', async () => {
    const clearByRegexp = jest.fn();
    const navigationRepository = {
      findOne: jest.fn().mockResolvedValue({ documentId: 'nav-1' }),
      find: jest.fn().mockResolvedValue([{ documentId: 'nav-1' }, { documentId: 'nav-1' }]),
    };
    (getNavigationRepository as jest.Mock).mockReturnValue(navigationRepository);
    const cacheContext = {
      strapi: {
        plugin: jest.fn(() => ({
          service: () => ({ clearByRegexp }),
        })),
      } as unknown as Core.Strapi,
    };
    (global as unknown as { strapi: Core.Strapi }).strapi = cacheContext.strapi;

    await expect(adminService(cacheContext).purgeNavigationCache('nav-1', true)).resolves.toEqual({
      success: true,
    });
    await expect(adminService(cacheContext).purgeNavigationsCache()).resolves.toEqual({
      success: true,
    });

    expect(clearByRegexp).toHaveBeenCalled();

    navigationRepository.findOne.mockResolvedValue(null);
    await expect(adminService(cacheContext).purgeNavigationCache('missing')).rejects.toThrow(
      /Navigation is not defined/
    );
  });
});
