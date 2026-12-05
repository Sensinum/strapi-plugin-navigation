import { getNavigationRepository } from '../../../src/repositories';
import adminService from '../../../src/services/admin/admin';
import { getPluginModels, getPluginService } from '../../../src/utils';
import { buildTransactionalStrapi } from '../../utils';

jest.mock('../../../src/repositories');
jest.mock('../../../src/utils');
jest.mock('../../../src/config', () => ({
  configSetup: jest.fn().mockResolvedValue({ contentTypes: [] }),
}));

describe('adminService locale writes', () => {
  const { strapi, events, logError } = buildTransactionalStrapi();
  const audit = { emit: jest.fn() };
  const common = { readLocale: jest.fn(), getSlug: jest.fn(), emitEvent: jest.fn() };
  const repository = { save: jest.fn(), find: jest.fn() };

  let service: ReturnType<typeof adminService>;

  beforeEach(() => {
    jest.clearAllMocks();
    events.length = 0;

    audit.emit.mockImplementation((event: string) => events.push(`audit ${event}`));
    common.readLocale.mockResolvedValue({ defaultLocale: 'en', restLocale: ['de'] });
    common.getSlug.mockResolvedValue('main');
    common.emitEvent.mockImplementation(async ({ event }: { event: string }) => {
      events.push(`emit ${event}`);
    });
    repository.save.mockImplementation(async ({ locale }: { locale: string }) => {
      events.push(`save ${locale}`);

      return { id: locale === 'en' ? 1 : 2, documentId: 'navigation-doc', locale };
    });
    (getPluginModels as jest.Mock).mockReturnValue({
      masterModel: { uid: 'plugin::navigation.navigation' },
    });
    (getNavigationRepository as jest.Mock).mockReturnValue(repository);
    (getPluginService as jest.Mock).mockReturnValue(common);

    service = adminService({ strapi });
    jest.spyOn(service, 'getById').mockResolvedValue({ documentId: 'navigation-doc' } as any);
  });

  describe('post()', () => {
    const post = () =>
      service.post({ auditLog: audit, payload: { name: 'Main', visible: true } } as any);

    it('creates every locale in one transaction, and notifies after commit', async () => {
      await expect(post()).resolves.toEqual({
        id: 1,
        documentId: 'navigation-doc',
        locale: 'en',
        items: [],
      });

      expect(events).toEqual([
        'begin',
        'save en',
        'save de',
        'commit',
        'audit onChangeNavigation',
        'audit onChangeNavigation',
        'emit entry.create',
      ]);
      expect(repository.save).toHaveBeenLastCalledWith(
        expect.objectContaining({ documentId: 'navigation-doc', locale: 'de', slug: 'main' })
      );
    });

    it('rolls back the default locale when another locale fails, and notifies nobody', async () => {
      const failure = new Error('hook rejected the locale');
      repository.save.mockImplementation(async ({ locale }: { locale: string }) => {
        if (locale === 'de') {
          throw failure;
        }

        events.push(`save ${locale}`);

        return { id: 1, documentId: 'navigation-doc', locale };
      });

      await expect(post()).rejects.toBe(failure);

      expect(events).toEqual(['begin', 'save en', 'rollback']);
      expect(audit.emit).not.toHaveBeenCalled();
      expect(common.emitEvent).not.toHaveBeenCalled();
    });

    it.each([
      [
        'the audit log',
        () =>
          audit.emit.mockImplementation(() => {
            throw new Error('listener crashed');
          }),
      ],
      [
        'the entry.create event',
        () => common.emitEvent.mockRejectedValue(new Error('listener crashed')),
      ],
    ])(
      'still returns the created navigation when %s fails after commit',
      async (listener, breakListener) => {
        breakListener();

        await expect(post()).resolves.toMatchObject({ documentId: 'navigation-doc' });

        expect(events).toContain('commit');
        expect(logError).toHaveBeenCalledWith(
          expect.stringMatching(new RegExp(`navigation-doc.*${listener}`)),
          expect.any(Error)
        );
      }
    );
  });

  describe('refreshNavigationLocale()', () => {
    beforeEach(() => {
      repository.find.mockResolvedValue([
        { name: 'Main', visible: true, slug: 'main', documentId: 'main-doc' },
        { name: 'Footer', visible: false, slug: 'footer', documentId: 'footer-doc' },
      ]);
      repository.save.mockImplementation(async ({ documentId }: { documentId: string }) => {
        events.push(`save ${documentId}`);
      });
    });

    it('adds the new locale to every navigation in one transaction, one after another', async () => {
      await service.refreshNavigationLocale('fr');

      expect(events).toEqual(['begin', 'save main-doc', 'save footer-doc', 'commit']);
      expect(repository.save).toHaveBeenCalledWith({
        name: 'Footer',
        visible: false,
        locale: 'fr',
        slug: 'footer',
        documentId: 'footer-doc',
      });
    });

    it('rolls back every navigation when one fails, and stops there', async () => {
      const failure = new Error('hook rejected the locale');
      repository.save.mockRejectedValueOnce(failure);

      await expect(service.refreshNavigationLocale('fr')).rejects.toBe(failure);

      expect(events).toEqual(['begin', 'rollback']);
      expect(repository.save).toHaveBeenCalledTimes(1);
    });
  });
});
