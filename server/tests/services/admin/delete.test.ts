import { getNavigationItemRepository, getNavigationRepository } from '../../../src/repositories';
import adminService from '../../../src/services/admin/admin';
import { buildTransactionalStrapi } from '../../utils';

jest.mock('../../../src/repositories');
jest.mock('../../../src/utils');
jest.mock('../../../src/config', () => ({
  configSetup: jest.fn().mockResolvedValue({ contentTypes: [] }),
}));

describe('adminService.delete()', () => {
  const { strapi, events, logError } = buildTransactionalStrapi();
  const audit = { emit: jest.fn() };
  const navigationRepository = { findOne: jest.fn(), find: jest.fn(), remove: jest.fn() };
  const itemRepository = { findForMasterIds: jest.fn(), removeForIds: jest.fn() };
  const navigation = { id: 1, documentId: 'navigation-doc', locale: 'en' };

  let service: ReturnType<typeof adminService>;

  const remove = () => service.delete({ auditLog: audit, documentId: 'navigation-doc' } as any);

  beforeEach(() => {
    jest.clearAllMocks();
    events.length = 0;

    audit.emit.mockImplementation((event: string) => events.push(`audit ${event}`));
    navigationRepository.findOne.mockResolvedValue(navigation);
    navigationRepository.find.mockResolvedValue([
      navigation,
      { ...navigation, id: 2, locale: 'de' },
    ]);
    navigationRepository.remove.mockImplementation(async () => {
      events.push('remove navigation');
    });
    itemRepository.findForMasterIds.mockImplementation(async () => {
      events.push('read items');

      return [{ documentId: 'item-a' }, { documentId: undefined }, { documentId: 'item-b' }];
    });
    itemRepository.removeForIds.mockImplementation(async (ids: string[]) => {
      events.push(`remove items ${ids.join(', ')}`);
    });
    (getNavigationRepository as jest.Mock).mockReturnValue(navigationRepository);
    (getNavigationItemRepository as jest.Mock).mockReturnValue(itemRepository);

    service = adminService({ strapi });
    jest.spyOn(service, 'getById').mockResolvedValue(navigation as any);
  });

  it('removes the items and the navigation in one transaction, and audits after commit', async () => {
    await remove();

    expect(itemRepository.findForMasterIds).toHaveBeenCalledWith([1, 2]);
    expect(events).toEqual([
      'read items',
      'begin',
      'remove items item-a, item-b',
      'remove navigation',
      'commit',
      'audit onNavigationDeletion',
    ]);
    expect(audit.emit).toHaveBeenCalledWith('onNavigationDeletion', {
      entity: navigation,
      actionType: 'DELETE',
    });
  });

  it('keeps the navigation when an item delete fails, and audits nothing', async () => {
    const failure = new Error('hook rejected the delete');
    itemRepository.removeForIds.mockRejectedValue(failure);

    await expect(remove()).rejects.toBe(failure);

    expect(events).toEqual(['read items', 'begin', 'rollback']);
    expect(navigationRepository.remove).not.toHaveBeenCalled();
    expect(audit.emit).not.toHaveBeenCalled();
  });

  it('still resolves when the audit log fails after commit', async () => {
    const failure = new Error('audit log unavailable');
    audit.emit.mockImplementation(() => {
      throw failure;
    });

    await expect(remove()).resolves.toBeUndefined();

    expect(events).toContain('commit');
    expect(logError).toHaveBeenCalledWith(expect.stringContaining('navigation-doc'), failure);
  });
});
