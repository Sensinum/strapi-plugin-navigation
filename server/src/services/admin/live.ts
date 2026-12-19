import { Core } from '@strapi/strapi';

import { FillNavigationError } from '../../app-errors';
import { getNavigationItemRepository, getNavigationRepository } from '../../repositories';
import { NavigationDBSchema, NavigationItemDBSchema, NavigationView } from '../../schemas';
import { getPluginModels, getPluginService } from '../../utils';
import type { NavigationEditor } from './editor';
import { I18nNavigationContentsCopyInput } from './types';
import { prepareAuditLog, processItems, sendAuditLog } from './utils';

const copyLiveLocale = async (
  context: { strapi: Core.Strapi },
  { source, target }: I18nNavigationContentsCopyInput
) => {
  const commonService = getPluginService(context, 'common');
  const sourceItems = source.items ?? [];
  const navigationRepository = getNavigationRepository(context);

  if (target.items?.length) {
    throw new FillNavigationError('Current navigation is non-empty');
  }

  if (!target.locale) {
    throw new FillNavigationError('Current navigation does not have specified locale');
  }

  if (!sourceItems.length) {
    throw new FillNavigationError('Source navigation is empty');
  }

  const entities = new Map();

  const itemProcessor = processItems({
    master: target,
    locale: target.locale,
    strapi: context.strapi,
    entities,
  });

  await commonService.createBranch({
    action: { create: true },
    masterEntity: await navigationRepository.findOne({
      filters: { documentId: target.documentId },
      locale: target.locale,
      populate: '*',
    }),
    navigationItems: await Promise.all(sourceItems.map(itemProcessor)),
    parentItem: undefined,
  });
};

export const liveNavigationEditor = (context: { strapi: Core.Strapi }): NavigationEditor => {
  const editor: NavigationEditor = {
    async get({ ids, locale }) {
      let filters: Record<string, unknown> = {};

      if (ids && ids.length) {
        filters.id = { $in: ids };
      }

      const dbResults = await getNavigationRepository(context).find({
        filters,
        locale: locale || '*',
        limit: Number.MAX_SAFE_INTEGER,
        populate: ['items', 'items.parent', 'items.audience', 'items.related'],
      });

      const buildItemsStructure = ({
        allItems,
        item,
        parent,
      }: {
        item: NavigationItemDBSchema;
        parent?: NavigationItemDBSchema;
        allItems: Array<NavigationItemDBSchema>;
      }): NavigationItemDBSchema => {
        const children = allItems.filter((child) => child.parent?.documentId === item.documentId);

        return {
          ...item,
          parent,
          items: children
            .map((child) =>
              buildItemsStructure({
                parent: item,
                item: child,
                allItems,
              })
            )
            .sort((a, b) => a.order - b.order),
        };
      };

      return dbResults.map((navigation: NavigationDBSchema) => ({
        ...navigation,
        items: navigation.items
          ?.filter((item) => !item.parent)
          .map((item) =>
            buildItemsStructure({
              allItems: navigation.items ?? [],
              item,
            })
          )
          .sort((a, b) => a.order - b.order),
      }));
    },

    async getById({ documentId, locale, populate = [] }) {
      const commonService = getPluginService(context, 'common');
      const { defaultLocale } = await commonService.readLocale();
      const filters: Record<string, any> = {
        documentId,
      };

      const navigation = await getNavigationRepository(context).findOne({
        filters,
        locale: locale || defaultLocale,
      });

      const dbNavigationItems = await getNavigationItemRepository(context).find({
        filters: { master: navigation.id },
        locale: locale || defaultLocale,
        limit: Number.MAX_SAFE_INTEGER,
        order: [{ order: 'asc' }],
        populate: ['parent', 'audience', ...populate],
      });

      return {
        ...navigation,
        items: commonService
          .buildNestedStructure({
            navigationItems: dbNavigationItems,
          })
          .filter(({ parent }) => !parent),
      };
    },

    async post({ auditLog, payload }) {
      const { masterModel } = getPluginModels(context);

      const commonService = getPluginService(context, 'common');

      const { defaultLocale, restLocale } = await commonService.readLocale();

      const repository = getNavigationRepository(context);

      const navigationSummary: NavigationView[] = [];

      const { name, visible } = payload;
      const slug = await commonService.getSlug({ query: name });

      const mainNavigation = await repository.save({
        name,
        visible,
        locale: defaultLocale,
        slug,
      });

      navigationSummary.push(await editor.getById({ documentId: mainNavigation.documentId }));

      for (const localeCode of restLocale) {
        const newLocaleNavigation = await repository.save({
          name,
          visible,
          locale: localeCode,
          slug,
          documentId: mainNavigation.documentId,
        });

        navigationSummary.push(
          await editor.getById({ documentId: newLocaleNavigation.documentId })
        );
      }

      navigationSummary.map((navigation) => {
        sendAuditLog(auditLog, 'onChangeNavigation', {
          actionType: 'CREATE',
          oldEntity: navigation,
          newEntity: navigation,
        });
      });

      await commonService.emitEvent({
        entity: mainNavigation,
        event: 'entry.create',
        uid: masterModel.uid,
      });

      return {
        ...mainNavigation,
        items: [],
      };
    },

    async put({ auditLog, payload }) {
      const { masterModel } = getPluginModels(context);

      const commonService = getPluginService(context, 'common');
      const { defaultLocale, restLocale } = await commonService.readLocale();

      const repository = getNavigationRepository(context);

      const { name, visible, items } = payload;

      const currentNavigation = await repository.findOne({
        filters: { documentId: payload.documentId },
        locale: payload.locale,
        populate: '*',
      });
      const currentNavigationAsDTO = await editor.getById({
        documentId: payload.documentId,
        locale: payload.locale,
      });

      const detailsHaveChanged =
        currentNavigation.name !== name || currentNavigation.visible !== visible;

      if (detailsHaveChanged) {
        const newSlug = name
          ? await commonService.getSlug({
              query: name,
            })
          : currentNavigation.slug;

        const allNavigations = await Promise.all(
          [defaultLocale, ...restLocale].map((locale) =>
            repository.findOne({
              filters: { documentId: currentNavigation.documentId },
              locale,
            })
          )
        );

        for (const navigation of allNavigations) {
          await repository.save({
            documentId: navigation.documentId,
            id: navigation.id,
            slug: newSlug,
            locale: navigation.locale,
            name,
            visible,
          });
        }
      }

      await commonService
        .analyzeBranch({
          navigationItems: items ?? [],
          masterEntity: currentNavigation,
          prevAction: {},
        })
        .then(prepareAuditLog)
        .then(async (actionType) => {
          const newEntity = await editor.getById({ documentId: currentNavigation.documentId });

          sendAuditLog(auditLog, 'onChangeNavigation', {
            actionType,
            oldEntity: currentNavigationAsDTO,
            newEntity,
          });
        });

      await commonService.emitEvent({
        entity: await repository.findOne({
          filters: { documentId: payload.documentId },
          populate: '*',
        }),
        event: 'entry.update',
        uid: masterModel.uid,
      });

      return await editor.getById({
        documentId: payload.documentId,
        locale: payload.locale,
        populate: ['related'],
      });
    },

    async delete({ auditLog, documentId }) {
      const navigationRepository = getNavigationRepository(context);
      const navigationItemRepository = getNavigationItemRepository(context);

      const navigationAsDTO = await editor.getById({ documentId });

      // TODO: remove when cascade deletion is present
      // NOTE: Delete many with relation `where` crashes ORM
      const cleanNavigationItems = async (masterIds: Array<number>) => {
        if (masterIds.length < 1) {
          return;
        }

        navigationItemRepository.removeForIds(
          await navigationItemRepository
            .findForMasterIds(masterIds)
            .then((_: Array<NavigationItemDBSchema>) =>
              _.reduce<Array<string>>((acc, { documentId }) => {
                if (documentId) {
                  acc.push(documentId);
                }

                return acc;
              }, [])
            )
        );
      };

      const navigation = await navigationRepository.findOne({
        filters: { documentId },
        populate: '*',
      });
      const allNavigations = await navigationRepository.find({
        filters: { documentId: navigation.documentId },
        locale: '*',
        populate: '*',
      });

      await cleanNavigationItems(allNavigations.map(({ id }: NavigationDBSchema) => id));
      await navigationRepository.remove({ documentId: navigation.documentId, locale: '*' });

      sendAuditLog(auditLog, 'onNavigationDeletion', {
        entity: navigationAsDTO,
        actionType: 'DELETE',
      });
    },

    async refreshNavigationLocale(newLocale) {
      if (!newLocale) {
        return;
      }

      const commonService = getPluginService(context, 'common');

      const { defaultLocale } = await commonService.readLocale();

      const repository = getNavigationRepository(context);

      const navigations = await repository.find({
        limit: Number.MAX_SAFE_INTEGER,
        locale: defaultLocale,
      });

      await Promise.all(
        navigations.map(({ name, visible, slug, documentId }) =>
          repository.save({
            name,
            visible,
            locale: newLocale,
            slug,
            documentId,
          })
        )
      );
    },

    async fillFromOtherLocale({ auditLog, source, target, documentId }) {
      const targetEntity = await editor.getById({ documentId, locale: target });

      return await copyLiveLocale(context, {
        source: await editor.getById({ documentId, locale: source, populate: ['related'] }),
        target: targetEntity,
      })
        .then(() => editor.getById({ documentId, locale: target, populate: ['related'] }))
        .then((newEntity) => {
          sendAuditLog(auditLog, 'onChangeNavigation', {
            actionType: 'UPDATE',
            oldEntity: targetEntity,
            newEntity,
          });

          return newEntity;
        });
    },
  };

  return editor;
};
