import { InvalidParamNavigationError } from '../../../src/app-errors';
import { getNavigationRepository } from '../../../src/repositories';
import adminService, { AdminService } from '../../../src/services/admin/admin';
import commonService from '../../../src/services/common/common';
import { getPluginModels, getPluginService } from '../../../src/utils';
import { buildTransactionalStrapi } from '../../utils';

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
  const { strapi, events, logError } = buildTransactionalStrapi();
  const audit = { emit: jest.fn() };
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
    events.length = 0;

    (getPluginModels as jest.Mock).mockReturnValue({
      masterModel: { uid: 'plugin::navigation.navigation' },
    });
    (getNavigationRepository as jest.Mock).mockReturnValue(repository);
    repository.save.mockImplementation(async () => {
      events.push('save details');
    });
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
    jest.spyOn(common, 'analyzeBranch').mockImplementation(async () => {
      events.push('analyze branch');

      return [];
    });
    jest.spyOn(common, 'emitEvent').mockImplementation(async () => {
      events.push('emit entry.update');
    });
    (getPluginService as jest.Mock).mockImplementation((_context, name: string) =>
      name === 'common' ? common : undefined
    );

    service = adminService({ strapi });
    audit.emit.mockReset().mockImplementation((event: string) => events.push(`audit ${event}`));
    put = (input) => service.put({ auditLog: audit, ...input } as any);
    jest.spyOn(service, 'getById').mockResolvedValue({} as any);
  });

  describe('transactional save', () => {
    const renamed = () => ({ ...buildPayload([]), name: 'Renamed' });

    beforeEach(() => {
      jest.spyOn(common, 'isStrictMode').mockResolvedValue(false);
      jest.spyOn(common, 'getSlug').mockResolvedValue('renamed');
    });

    it('writes the details and the items inside one transaction, and notifies after commit', async () => {
      await put({ payload: renamed() });

      expect(events).toEqual([
        'begin',
        'save details',
        'analyze branch',
        'commit',
        'audit onChangeNavigation',
        'emit entry.update',
      ]);
    });

    it('rolls back the details when an item write fails, and notifies nobody', async () => {
      const failure = new Error('hook rejected the item');
      (common.analyzeBranch as jest.Mock).mockRejectedValue(failure);

      await expect(put({ payload: renamed() })).rejects.toBe(failure);

      expect(events).toEqual(['begin', 'save details', 'rollback']);
      expect(audit.emit).not.toHaveBeenCalled();
      expect(common.emitEvent).not.toHaveBeenCalled();
    });

    it('rolls back when the details write fails, before any item is written', async () => {
      const failure = new Error('hook rejected the rename');
      repository.save.mockRejectedValue(failure);

      await expect(put({ payload: renamed() })).rejects.toBe(failure);

      expect(events).toEqual(['begin', 'rollback']);
      expect(common.analyzeBranch).not.toHaveBeenCalled();
    });

    it('does not open a transaction when the strict check rejects the tree', async () => {
      jest.spyOn(common, 'isStrictMode').mockResolvedValue(true);

      await expect(put({ payload: buildPayload(conflictingItems) })).rejects.toThrow(
        InvalidParamNavigationError
      );

      expect(events).toEqual([]);
    });

    describe.each([
      [
        'the audit log',
        'the audit log',
        (failure: Error) =>
          audit.emit.mockImplementation(() => {
            throw failure;
          }),
      ],
      [
        'the entry.update event',
        'the entry.update event',
        (failure: Error) => (common.emitEvent as jest.Mock).mockRejectedValue(failure),
      ],
      [
        'reading the saved navigation for the audit log',
        'the audit log',
        (failure: Error) =>
          // The first read is the navigation as it was before the save, so only the audit read fails.
          (service.getById as jest.Mock).mockResolvedValueOnce({}).mockRejectedValueOnce(failure),
      ],
    ])('when %s fails after commit', (_title, listener, breakListener) => {
      it('still returns the saved navigation, and logs what failed with the document', async () => {
        const failure = new Error('listener crashed');
        const saved = { documentId: 'navigation-doc' };
        (service.getById as jest.Mock).mockResolvedValue(saved);
        breakListener(failure);

        await expect(put({ payload: renamed() })).resolves.toBe(saved);

        expect(events).toContain('commit');
        expect(logError).toHaveBeenCalledTimes(1);
        expect(logError).toHaveBeenCalledWith(
          expect.stringMatching(new RegExp(`navigation-doc.*${listener}`)),
          failure
        );
      });

      it('keeps the other listener running', async () => {
        breakListener(new Error('listener crashed'));

        await put({ payload: renamed() });

        const eventNotified = events.includes('emit entry.update');
        const auditNotified = events.includes('audit onChangeNavigation');

        expect(listener === 'the entry.update event' ? auditNotified : eventNotified).toBe(true);
      });
    });

    it('writes the items inside the transaction when the details are unchanged', async () => {
      const getSlug = jest.spyOn(common, 'getSlug');

      await put({ payload: buildPayload([]) });

      expect(repository.save).not.toHaveBeenCalled();
      expect(getSlug).not.toHaveBeenCalled();
      expect(events).toEqual([
        'begin',
        'analyze branch',
        'commit',
        'audit onChangeNavigation',
        'emit entry.update',
      ]);
    });

    it('saves the details of every locale inside the transaction, with one slug', async () => {
      jest
        .spyOn(common, 'readLocale')
        .mockResolvedValue({ defaultLocale: 'en', restLocale: ['de', 'fr'] } as any);
      repository.findOne.mockImplementation(async ({ locale }: { locale: string }) => ({
        id: 1,
        documentId: 'navigation-doc',
        name: 'Main',
        visible: true,
        locale,
      }));

      await put({ payload: renamed() });

      expect(events.slice(0, 5)).toEqual([
        'begin',
        'save details',
        'save details',
        'save details',
        'analyze branch',
      ]);
      expect(repository.save.mock.calls.map(([saved]) => [saved.locale, saved.slug])).toEqual([
        ['en', 'renamed'],
        ['de', 'renamed'],
        ['fr', 'renamed'],
      ]);
    });

    it('keeps the current slug when the name is emptied', async () => {
      const getSlug = jest.spyOn(common, 'getSlug');
      repository.findOne.mockResolvedValue({
        id: 1,
        documentId: 'navigation-doc',
        name: 'Main',
        slug: 'current-slug',
        visible: true,
        locale: 'en',
      });

      await put({ payload: { ...buildPayload([]), name: '' } });

      expect(getSlug).not.toHaveBeenCalled();
      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: '', slug: 'current-slug' })
      );
    });

    it('audits the committed change and announces the stored navigation', async () => {
      const before = { name: 'before' };
      const after = { name: 'after' };
      const returned = { name: 'returned' };
      const stored = { id: 1, documentId: 'navigation-doc' };
      (service.getById as jest.Mock)
        .mockResolvedValueOnce(before)
        .mockResolvedValueOnce(after)
        .mockResolvedValueOnce(returned);
      (common.analyzeBranch as jest.Mock).mockResolvedValue([{ create: true }]);
      repository.findOne.mockResolvedValue(stored);

      await expect(put({ payload: buildPayload([]) })).resolves.toBe(returned);

      expect(audit.emit).toHaveBeenCalledWith('onChangeNavigation', {
        actionType: 'CREATE',
        oldEntity: before,
        newEntity: after,
      });
      expect(common.emitEvent).toHaveBeenCalledWith({
        entity: stored,
        event: 'entry.update',
        uid: 'plugin::navigation.navigation',
      });
      expect(service.getById).toHaveBeenLastCalledWith({
        documentId: 'navigation-doc',
        locale: 'en',
        populate: ['related'],
      });
    });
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

      // An invalid parameter, so the controller answers 400 with the message.
      await expect(put({ payload: sameEntryTwice() })).rejects.toThrow(InvalidParamNavigationError);
    });
  });
});
