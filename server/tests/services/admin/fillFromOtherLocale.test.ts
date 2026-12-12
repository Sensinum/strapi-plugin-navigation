import { FillNavigationError } from '../../../src/app-errors';
import { getNavigationRepository } from '../../../src/repositories';
import adminService from '../../../src/services/admin/admin';
import { getPluginService } from '../../../src/utils';
import { buildTransactionalStrapi } from '../../utils';

jest.mock('../../../src/repositories');
jest.mock('../../../src/utils');
jest.mock('../../../src/config', () => ({
  configSetup: jest.fn().mockResolvedValue({ contentTypes: [] }),
}));

describe('adminService.fillFromOtherLocale()', () => {
  const { strapi, events, logError } = buildTransactionalStrapi();
  const audit = { emit: jest.fn() };
  const common = { createBranch: jest.fn() };
  const repository = { findOne: jest.fn() };

  const sourceItem = { title: 'Home', type: 'INTERNAL', path: '/home', items: [] };
  const copied = { documentId: 'navigation-doc', locale: 'de', items: [sourceItem] };

  let target: { documentId: string; locale: string; items: unknown[] };
  let service: ReturnType<typeof adminService>;

  const fill = () =>
    service.fillFromOtherLocale({
      auditLog: audit,
      documentId: 'navigation-doc',
      source: 'en',
      target: 'de',
    } as any);

  beforeEach(() => {
    jest.clearAllMocks();
    events.length = 0;
    target = { documentId: 'navigation-doc', locale: 'de', items: [] };

    audit.emit.mockImplementation((event: string) => events.push(`audit ${event}`));
    common.createBranch.mockImplementation(async () => {
      events.push('create branch');

      return [];
    });
    repository.findOne.mockImplementation(async () => {
      events.push('read master');

      return { id: 2, documentId: 'navigation-doc', locale: 'de' };
    });
    (getNavigationRepository as jest.Mock).mockReturnValue(repository);
    (getPluginService as jest.Mock).mockReturnValue(common);

    service = adminService({ strapi });
    jest
      .spyOn(service, 'getById')
      .mockImplementation(async ({ locale, populate }: any) =>
        locale === 'en'
          ? ({ documentId: 'navigation-doc', locale: 'en', items: [sourceItem] } as any)
          : populate
            ? (copied as any)
            : (target as any)
      );
  });

  it('copies the items in one transaction, and audits after commit', async () => {
    await expect(fill()).resolves.toBe(copied);

    expect(events).toEqual([
      'read master',
      'begin',
      'create branch',
      'commit',
      'audit onChangeNavigation',
    ]);
    expect(audit.emit).toHaveBeenCalledWith('onChangeNavigation', {
      actionType: 'UPDATE',
      oldEntity: target,
      newEntity: copied,
    });
  });

  it('rolls the copy back when an item write fails, so the target stays empty for a retry', async () => {
    const failure = new Error('hook rejected the item');
    common.createBranch.mockRejectedValue(failure);

    await expect(fill()).rejects.toBe(failure);

    expect(events).toEqual(['read master', 'begin', 'rollback']);
    expect(audit.emit).not.toHaveBeenCalled();
  });

  it('rejects a non-empty target before opening a transaction', async () => {
    target.items = [sourceItem];

    await expect(fill()).rejects.toThrow(FillNavigationError);

    expect(events).toEqual([]);
  });

  it('still returns the copied navigation when the audit log fails after commit', async () => {
    const failure = new Error('audit log unavailable');
    audit.emit.mockImplementation(() => {
      throw failure;
    });

    await expect(fill()).resolves.toBe(copied);

    expect(events).toContain('commit');
    expect(logError).toHaveBeenCalledWith(expect.stringContaining('navigation-doc'), failure);
  });
});
