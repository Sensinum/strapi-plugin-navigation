import { Core } from '@strapi/strapi';

import { FillNavigationError } from '../../../src/app-errors';
import { liveNavigationEditor } from '../../../src/services/admin/live';
import { getNavigationItemRepository, getNavigationRepository } from '../../../src/repositories';
import { getPluginModels, getPluginService } from '../../../src/utils';

jest.mock('../../../src/repositories', () => ({
  getNavigationRepository: jest.fn(),
  getNavigationItemRepository: jest.fn(),
}));

jest.mock('../../../src/utils', () => ({
  ...jest.requireActual('../../../src/utils'),
  getPluginService: jest.fn(),
  getPluginModels: jest.fn(),
}));

const auditLog = { emit: jest.fn() };

const navigation = {
  id: 1,
  documentId: 'nav-1',
  name: 'Main',
  slug: 'main',
  locale: 'en',
  visible: true,
};

const parentItem = {
  id: 10,
  documentId: 'item-parent',
  title: 'Parent',
  type: 'WRAPPER',
  uiRouterKey: 'parent',
  menuAttached: false,
  order: 1,
  collapsed: false,
  parent: null,
};

const childItem = {
  id: 11,
  documentId: 'item-child',
  title: 'Child',
  type: 'EXTERNAL',
  uiRouterKey: 'child',
  menuAttached: false,
  order: 0,
  collapsed: false,
  parent: { documentId: 'item-parent' },
};

describe('liveNavigationEditor', () => {
  const navigationRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
  };
  const itemRepository = {
    find: jest.fn(),
    findForMasterIds: jest.fn(),
    removeForIds: jest.fn(),
  };
  const commonService = {
    readLocale: jest.fn(),
    getSlug: jest.fn(),
    emitEvent: jest.fn(),
    analyzeBranch: jest.fn(),
    createBranch: jest.fn(),
    buildNestedStructure: jest.fn(),
  };
  const context = { strapi: {} as Core.Strapi };

  beforeEach(() => {
    jest.clearAllMocks();
    (getNavigationRepository as jest.Mock).mockReturnValue(navigationRepository);
    (getNavigationItemRepository as jest.Mock).mockReturnValue(itemRepository);
    (getPluginService as jest.Mock).mockReturnValue(commonService);
    (getPluginModels as jest.Mock).mockReturnValue({
      masterModel: { uid: 'plugin::navigation.navigation' },
    });
    commonService.readLocale.mockResolvedValue({ defaultLocale: 'en', restLocale: ['fr'] });
    commonService.getSlug.mockResolvedValue('main');
    commonService.buildNestedStructure.mockImplementation(({ navigationItems }) => navigationItems);
    commonService.analyzeBranch.mockResolvedValue([]);
    navigationRepository.findOne.mockResolvedValue(navigation);
    itemRepository.find.mockResolvedValue([parentItem, childItem]);
  });

  it('nests live items under their parents and sorts siblings by order', async () => {
    navigationRepository.find.mockResolvedValue([
      {
        ...navigation,
        items: [parentItem, childItem],
      },
    ]);

    const result = await liveNavigationEditor(context).get({ ids: ['1'], locale: 'en' });

    expect(navigationRepository.find).toHaveBeenCalledWith(
      expect.objectContaining({
        filters: { id: { $in: ['1'] } },
        locale: 'en',
      })
    );
    expect(result[0].items).toEqual([
      expect.objectContaining({
        documentId: 'item-parent',
        items: [expect.objectContaining({ documentId: 'item-child' })],
      }),
    ]);
  });

  it('reads one live navigation with nested root items', async () => {
    const result = await liveNavigationEditor(context).getById({ documentId: 'nav-1' });

    expect(navigationRepository.findOne).toHaveBeenCalledWith({
      filters: { documentId: 'nav-1' },
      locale: 'en',
    });
    expect(result.items).toEqual([parentItem]);
  });

  it('creates a live navigation for the default locale and each extra locale', async () => {
    navigationRepository.save
      .mockResolvedValueOnce(navigation)
      .mockResolvedValueOnce({ ...navigation, locale: 'fr' });

    const result = await liveNavigationEditor(context).post({
      auditLog,
      payload: { name: 'Main', visible: true },
    });

    expect(navigationRepository.save).toHaveBeenCalledTimes(2);
    expect(navigationRepository.save).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ locale: 'fr', documentId: 'nav-1' })
    );
    expect(auditLog.emit).toHaveBeenCalled();
    expect(commonService.emitEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'entry.create' })
    );
    expect(result).toEqual(expect.objectContaining({ documentId: 'nav-1', items: [] }));
  });

  it('updates live navigation details across locales and returns the saved tree', async () => {
    navigationRepository.findOne
      .mockResolvedValueOnce(navigation)
      .mockResolvedValueOnce(navigation)
      .mockResolvedValueOnce({ ...navigation, id: 2, locale: 'fr' })
      .mockResolvedValue(navigation);

    await liveNavigationEditor(context).put({
      auditLog,
      payload: {
        id: 1,
        documentId: 'nav-1',
        locale: 'en',
        name: 'Renamed',
        visible: true,
        items: [],
      },
    });

    expect(commonService.getSlug).toHaveBeenCalledWith({ query: 'Renamed' });
    expect(navigationRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Renamed', locale: 'en' })
    );
    expect(commonService.analyzeBranch).toHaveBeenCalled();
  });

  it('deletes live items and every locale of the navigation', async () => {
    navigationRepository.find.mockResolvedValue([
      navigation,
      { ...navigation, id: 2, locale: 'fr' },
    ]);
    itemRepository.findForMasterIds.mockResolvedValue([
      { documentId: 'item-parent' },
      { documentId: undefined },
    ]);

    await liveNavigationEditor(context).delete({ auditLog, documentId: 'nav-1' });

    expect(itemRepository.findForMasterIds).toHaveBeenCalledWith([1, 2]);
    expect(itemRepository.removeForIds).toHaveBeenCalledWith(['item-parent']);
    expect(navigationRepository.remove).toHaveBeenCalledWith({ documentId: 'nav-1', locale: '*' });
    expect(auditLog.emit).toHaveBeenCalledWith(
      'onNavigationDeletion',
      expect.objectContaining({ actionType: 'DELETE' })
    );
  });

  it('copies default-locale navigations onto a new locale', async () => {
    navigationRepository.find.mockResolvedValue([navigation]);

    await liveNavigationEditor(context).refreshNavigationLocale('de');

    expect(navigationRepository.save).toHaveBeenCalledWith({
      name: 'Main',
      visible: true,
      locale: 'de',
      slug: 'main',
      documentId: 'nav-1',
    });
  });

  it('refuses to fill a locale when the source is empty or the target already has items', async () => {
    const editor = liveNavigationEditor(context);
    itemRepository.find.mockResolvedValue([]);
    commonService.buildNestedStructure.mockReturnValue([]);

    await expect(
      editor.fillFromOtherLocale({
        auditLog,
        documentId: 'nav-1',
        source: 'en',
        target: 'fr',
      })
    ).rejects.toThrow(/Source navigation is empty/);

    commonService.buildNestedStructure.mockReturnValue([parentItem]);

    await expect(
      editor.fillFromOtherLocale({
        auditLog,
        documentId: 'nav-1',
        source: 'en',
        target: 'fr',
      })
    ).rejects.toThrow(/non-empty/);
  });
});
