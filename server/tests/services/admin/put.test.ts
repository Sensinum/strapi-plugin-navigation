import { Core } from '@strapi/strapi';

import { InvalidParamNavigationError, NavigationError } from '../../../src/app-errors';
import { getNavigationRepository } from '../../../src/repositories';
import adminService, { AdminService } from '../../../src/services/admin/admin';
import commonService from '../../../src/services/common/common';
import { getPluginModels, getPluginService } from '../../../src/utils';
import { asProxy } from '../../utils';

jest.mock('../../../src/repositories');
jest.mock('../../../src/utils');
jest.mock('@strapi/utils', () => ({
  sanitize: { sanitizers: { defaultSanitizeOutput: jest.fn().mockResolvedValue({}) } },
}));
jest.mock('../../../src/config', () => ({
  configSetup: jest.fn().mockResolvedValue({ contentTypes: [] }),
}));

const entry = (documentId: string) => ({ __type: 'api::page.page', documentId });

describe('adminService.put()', () => {
  const strapi = asProxy<Core.Strapi>({});
  const repository = { findOne: jest.fn(), save: jest.fn() };

  const buildPayload = (items: unknown[]) =>
    ({
      documentId: 'navigation-doc',
      locale: 'en',
      name: 'Main',
      visible: true,
      items,
    }) as any;

  let common: ReturnType<typeof commonService>;
  let put: (input: { payload: unknown }) => ReturnType<AdminService['put']>;
  let service: ReturnType<typeof adminService>;

  beforeEach(() => {
    jest.clearAllMocks();

    (getPluginModels as jest.Mock).mockReturnValue({
      masterModel: { uid: 'plugin::navigation.navigation' },
    });
    (getNavigationRepository as jest.Mock).mockReturnValue(repository);
    repository.findOne.mockResolvedValue({
      id: 1,
      documentId: 'navigation-doc',
      name: 'Main',
      visible: true,
      locale: 'en',
    });

    common = commonService({ strapi });
    jest
      .spyOn(common, 'readLocale')
      .mockResolvedValue({ defaultLocale: 'en', restLocale: [] } as any);
    jest.spyOn(common, 'analyzeBranch').mockResolvedValue([]);
    jest.spyOn(common, 'emitEvent').mockResolvedValue(undefined as any);
    (getPluginService as jest.Mock).mockImplementation((_context, name: string) =>
      name === 'common' ? common : undefined
    );

    service = adminService({ strapi });
    put = (input) => service.put({ auditLog: jest.fn(), ...input } as any);
    jest.spyOn(service, 'getById').mockResolvedValue({} as any);
  });

  const conflictingItems = [
    { title: 'First', type: 'INTERNAL', path: '/test', related: entry('1') },
    { title: 'Second', type: 'INTERNAL', path: '/test', related: entry('2') },
  ];

  it('rejects a conflicting tree in strict mode before any write', async () => {
    jest.spyOn(common, 'isStrictMode').mockResolvedValue(true);

    await expect(put({ payload: buildPayload(conflictingItems) })).rejects.toThrow(
      InvalidParamNavigationError
    );

    expect(repository.save).not.toHaveBeenCalled();
    expect(common.analyzeBranch).not.toHaveBeenCalled();
  });

  it('rejects before saving the navigation details, even when the details changed', async () => {
    jest.spyOn(common, 'isStrictMode').mockResolvedValue(true);
    const getSlug = jest.spyOn(common, 'getSlug').mockResolvedValue('renamed');

    await expect(
      put({ payload: { ...buildPayload(conflictingItems), name: 'Renamed' } })
    ).rejects.toThrow(InvalidParamNavigationError);

    expect(getSlug).not.toHaveBeenCalled();
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('saves changed details when the tree is accepted', async () => {
    jest.spyOn(common, 'isStrictMode').mockResolvedValue(true);
    jest.spyOn(common, 'getSlug').mockResolvedValue('renamed');

    await put({ payload: { ...buildPayload([]), name: 'Renamed' } });

    expect(repository.save).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Renamed', slug: 'renamed' })
    );
  });

  it('runs the branch analysis in strict mode so the sibling check is skipped', async () => {
    jest.spyOn(common, 'isStrictMode').mockResolvedValue(true);

    await put({ payload: buildPayload([]) });

    expect(common.analyzeBranch).toHaveBeenCalledWith(
      expect.objectContaining({ strictMode: true })
    );
  });

  it('passes strict mode off to the branch analysis, which keeps the sibling check', async () => {
    jest.spyOn(common, 'isStrictMode').mockResolvedValue(false);

    await put({ payload: buildPayload(conflictingItems) });

    expect(common.analyzeBranch).toHaveBeenCalledWith(
      expect.objectContaining({ strictMode: false })
    );
  });

  describe('with the real branch analysis', () => {
    // A stored child (id 5) and a new child, both pointing to the same entry at the same path.
    const sameEntryTwice = () =>
      buildPayload([
        {
          documentId: 'parent-doc',
          id: 4,
          title: 'Parent',
          type: 'WRAPPER',
          path: null,
          items: [
            {
              documentId: 'child-doc',
              id: 5,
              title: 'Stored',
              type: 'INTERNAL',
              path: '/test',
              related: entry('1'),
            },
            { title: 'Added', type: 'INTERNAL', path: '/test', related: entry('1') },
          ],
        },
      ]);

    // The same entry at the same path, but each copy sits under its own parent.
    const sameEntryUnderTwoParents = () =>
      buildPayload([
        {
          documentId: 'parent-a-doc',
          id: 4,
          title: 'Parent A',
          type: 'WRAPPER',
          path: null,
          items: [
            {
              documentId: 'child-doc',
              id: 5,
              title: 'Stored',
              type: 'INTERNAL',
              path: '/test',
              related: entry('1'),
            },
          ],
        },
        {
          documentId: 'parent-b-doc',
          id: 6,
          title: 'Parent B',
          type: 'WRAPPER',
          path: null,
          items: [{ title: 'Added', type: 'INTERNAL', path: '/test', related: entry('1') }],
        },
      ]);

    beforeEach(() => {
      (common.analyzeBranch as jest.Mock).mockRestore();
      jest.spyOn(common, 'createBranch').mockResolvedValue([]);
      jest.spyOn(common, 'removeBranch').mockResolvedValue([]);
    });

    it('rejects the same entry twice under one parent in strict mode', async () => {
      jest.spyOn(common, 'isStrictMode').mockResolvedValue(true);

      await expect(put({ payload: sameEntryTwice() })).rejects.toThrow(InvalidParamNavigationError);
    });

    it('lets the same entry share a path under different parents in strict mode', async () => {
      jest.spyOn(common, 'isStrictMode').mockResolvedValue(true);

      await expect(put({ payload: sameEntryUnderTwoParents() })).resolves.toBeDefined();
    });

    it('keeps the sibling duplicate rule when strict mode is off', async () => {
      jest.spyOn(common, 'isStrictMode').mockResolvedValue(false);

      await expect(put({ payload: sameEntryTwice() })).rejects.toThrow(NavigationError);
    });
  });
});
