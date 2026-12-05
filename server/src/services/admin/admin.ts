import { Core, UID } from '@strapi/strapi';
import { errors } from '@strapi/utils';
import {
  differenceBy,
  find,
  get,
  isEmpty,
  isObject,
  last,
  pick,
  toString,
  upperFirst,
} from 'lodash';
import pluralize from 'pluralize';
import { FillNavigationError, InvalidParamNavigationError } from '../../app-errors';
import { ConfigContentTypeDTO, NavigationDTO, NavigationPluginConfigDTO } from '../../dtos';
import {
  getAudienceRepository,
  getGenericRepository,
  getNavigationItemRepository,
  getNavigationRepository,
} from '../../repositories';
import {
  DynamicSchemas,
  NavigationDBSchema,
  NavigationItemCustomField,
  NavigationItemDBSchema,
  ReadNavigationItemFromLocaleSchema,
  contentTypeFullSchema,
  readNavigationItemFromLocaleSchema,
} from '../../schemas';
import {
  ALLOWED_CONTENT_TYPES,
  CONTENT_TYPES_NAME_FIELDS_DEFAULTS,
  KIND_TYPES,
  RESTRICTED_CONTENT_TYPES,
  getPluginModels,
  getPluginService,
  isContentTypeEligible,
  singularize,
  validateAdditionalFields,
} from '../../utils';
import {
  ConfigInput,
  DeleteInput,
  FillFromOtherLocaleInput,
  GetByIdInput,
  GetContentTypeItemsInput,
  GetInput,
  I18nNavigationContentsCopyInput,
  PostInput,
  PutInput,
  ReadNavigationItemFromLocaleInput,
  UpdateConfigInput,
} from './types';
import {
  getCacheStatus,
  intercalate,
  logIfFails,
  prepareAuditLog,
  processItems,
  sendAuditLog,
} from './utils';

export type AdminService = ReturnType<typeof adminService>;

const adminService = (context: { strapi: Core.Strapi }) => ({
  async config({ viaSettingsPage = false }: ConfigInput): Promise<NavigationPluginConfigDTO> {
    const commonService = getPluginService(context, 'common');
    const cacheStatus = await getCacheStatus(context);

    const pluginStore = await commonService.getPluginStore();
    const config = await pluginStore
      .get({
        key: 'config',
      })
      .then(DynamicSchemas.configSchema.parse);

    const {
      additionalFields,
      cascadeMenuAttached,
      contentTypesPopulate,
      contentTypesNameFields,
      defaultContentType,
      pathDefaultFields,
      allowedLevels,
      preferCustomContentTypes,
      strictMode,
    } = config;

    const isGQLPluginEnabled = !!context.strapi.plugin('graphql');

    let extendedResult: Record<string, unknown> = {
      allowedContentTypes: ALLOWED_CONTENT_TYPES,
      restrictedContentTypes: RESTRICTED_CONTENT_TYPES,
      availableAudience: [],
    };
    const configContentTypes = await this.configContentTypes({});

    const result = {
      contentTypes: await this.configContentTypes({ viaSettingsPage }),
      contentTypesNameFields: {
        default: CONTENT_TYPES_NAME_FIELDS_DEFAULTS,
        ...(isObject(contentTypesNameFields) ? contentTypesNameFields : {}),
      },
      contentTypesPopulate: isObject(contentTypesPopulate) ? contentTypesPopulate : {},
      defaultContentType,
      pathDefaultFields: isObject(pathDefaultFields) ? pathDefaultFields : {},
      allowedLevels,
      additionalFields: viaSettingsPage
        ? additionalFields
        : additionalFields.filter((field) => typeof field === 'string' || !!field.enabled),
      gql: {
        navigationItemRelated: configContentTypes.map(({ gqlTypeName }) => gqlTypeName),
      },
      isGQLPluginEnabled: viaSettingsPage ? isGQLPluginEnabled : undefined,
      cascadeMenuAttached,
      preferCustomContentTypes,
      strictMode,
    };

    if (additionalFields.includes('audience')) {
      const audienceItems = await getAudienceRepository(context).find({}, Number.MAX_SAFE_INTEGER);

      extendedResult = {
        ...extendedResult,
        availableAudience: audienceItems,
      };
    }

    return {
      ...result,
      ...extendedResult,
      isCacheEnabled: cacheStatus.enabled,
      isCachePluginEnabled: cacheStatus.hasCachePlugin,
    };
  },

  async configContentTypes({
    viaSettingsPage = false,
  }: ConfigInput): Promise<ConfigContentTypeDTO[]> {
    const commonService = getPluginService(context, 'common');

    const pluginStore = await commonService.getPluginStore();

    const config = await pluginStore.get({ key: 'config' }).then(DynamicSchemas.configSchema.parse);

    const eligibleContentTypes = await Promise.all(
      config.contentTypes
        .filter(
          (contentType) =>
            !!context.strapi.contentTypes[contentType as any] && isContentTypeEligible(contentType)
        )
        .map(async (key) => {
          const item = contentTypeFullSchema.parse(strapi.contentTypes[key as any]);

          const { kind, options, uid } = item;
          const draftAndPublish = options?.draftAndPublish;

          const isSingleType = kind === KIND_TYPES.SINGLE;
          const isSingleTypeWithPublishFlow = isSingleType && draftAndPublish;

          const returnType = (available: boolean) => ({
            key,
            available,
          });

          if (isSingleType) {
            const repository = getGenericRepository(context, uid as UID.ContentType);

            if (isSingleTypeWithPublishFlow) {
              const itemsCountOrBypass = isSingleTypeWithPublishFlow
                ? await repository.count({}, 'published')
                : true;

              return returnType(itemsCountOrBypass !== 0);
            }

            const isAvailable = await repository.count({});

            return isAvailable !== 0
              ? returnType(true)
              : viaSettingsPage
                ? returnType(false)
                : undefined;
          }

          return returnType(true);
        })
    );

    return eligibleContentTypes.reduce((acc, current) => {
      if (!current?.key) {
        return acc;
      }

      const { key, available } = current;
      const item = contentTypeFullSchema.parse(context.strapi.contentTypes[key as any]);

      const relatedField = (item.associations || []).find(
        ({ model }) => model === 'navigationitem'
      );

      const {
        uid,
        options,
        info,
        collectionName,
        modelName,
        apiName,
        plugin,
        kind,
        pluginOptions = {},
      } = item;

      const isAvailable = available && !options?.hidden;

      if (!isAvailable) {
        return acc;
      }

      const { visible = true } = pluginOptions['content-manager'] || {};
      const { description = '', displayName = '' } = info;

      const findRouteConfig = find(
        get(context.strapi.api, `[${modelName}].config.routes`, []),
        <T extends { handler: string; path: string }>(route: T) => route.handler.includes('.find')
      );

      const findRoutePath = findRouteConfig && findRouteConfig.path.split('/')[1];

      const apiPath =
        findRoutePath && findRoutePath !== apiName ? findRoutePath : apiName || modelName;
      const isSingle = kind === KIND_TYPES.SINGLE;
      const endpoint = isSingle ? apiPath : pluralize(apiPath!);
      const relationName = singularize(modelName);
      const relationNameParts = typeof uid === 'string' ? last(uid.split('.'))!.split('-') : [];
      const contentTypeName =
        relationNameParts.length > 1
          ? relationNameParts.reduce((prev, curr) => `${prev}${upperFirst(curr)}`, '')
          : upperFirst(modelName);

      const gqlPlugin = context.strapi.plugin('graphql');
      const graphQlNamingPlugin = gqlPlugin?.service('utils');
      const gqlTypeName: string = graphQlNamingPlugin?.naming?.getTypeName(item) || '';

      acc.push({
        uid,
        name: relationName,
        draftAndPublish: options?.draftAndPublish,
        isSingle,
        description,
        collectionName,
        contentTypeName,
        label: displayName,
        relatedField: relatedField ? relatedField.alias : undefined,
        endpoint: endpoint!,
        plugin,
        available: isAvailable,
        visible,
        templateName: options?.templateName,
        gqlTypeName,
      });

      return acc;
    }, [] as ConfigContentTypeDTO[]);
  },

  async get({ ids, locale }: GetInput): Promise<NavigationDBSchema[]> {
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

  async getById({ documentId, locale, populate = [] }: GetByIdInput): Promise<NavigationDBSchema> {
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

  async post({ auditLog, payload }: PostInput): Promise<NavigationDTO> {
    const { masterModel } = getPluginModels(context);

    const commonService = getPluginService(context, 'common');

    const { defaultLocale, restLocale } = await commonService.readLocale();

    const repository = getNavigationRepository(context);

    const { name, visible } = payload;
    const slug = await commonService.getSlug({ query: name });

    // Every locale is created in one transaction, so a failing locale does not leave a navigation
    // that exists in only some of them.
    const { mainNavigation, localeNavigations } = await context.strapi.db.transaction(async () => {
      const mainNavigation = await repository.save({
        name,
        visible,
        locale: defaultLocale,
        slug,
      });
      const localeNavigations = [mainNavigation];

      for (const localeCode of restLocale) {
        localeNavigations.push(
          await repository.save({
            name,
            visible,
            locale: localeCode,
            slug,
            documentId: mainNavigation.documentId,
          })
        );
      }

      return { mainNavigation, localeNavigations };
    });

    // Committed from here on. Each listener is logged on its own, so one failing does not skip the other.
    const failedMessage = (listener: string) =>
      `Navigation "${mainNavigation.documentId}" was created, but ${listener} failed`;

    await logIfFails(context.strapi, failedMessage('the audit log'), async () => {
      for (const { documentId } of localeNavigations) {
        const navigation = await this.getById({ documentId });

        sendAuditLog(auditLog, 'onChangeNavigation', {
          actionType: 'CREATE',
          oldEntity: navigation,
          newEntity: navigation,
        });
      }
    });

    await logIfFails(context.strapi, failedMessage('the entry.create event'), () =>
      commonService.emitEvent({
        entity: mainNavigation,
        event: 'entry.create',
        uid: masterModel.uid,
      })
    );

    return {
      ...mainNavigation,
      items: [],
    };
  },

  async put({ auditLog, payload }: PutInput): Promise<NavigationDBSchema> {
    const { masterModel } = getPluginModels(context);

    const commonService = getPluginService(context, 'common');
    const { defaultLocale, restLocale } = await commonService.readLocale();

    const repository = getNavigationRepository(context);

    const { name, visible, items } = payload;

    // Checked on the submitted tree before the first write, so a rejected save changes nothing.
    const strictMode = await commonService.isStrictMode();
    commonService.assertNoPathConflicts({ navigationItems: items ?? [], strictMode });

    const currentNavigation = await repository.findOne({
      filters: { documentId: payload.documentId },
      locale: payload.locale,
      populate: '*',
    });
    const currentNavigationAsDTO = await this.getById({
      documentId: payload.documentId,
      locale: payload.locale,
    });

    const detailsHaveChanged =
      currentNavigation.name !== name || currentNavigation.visible !== visible;

    // The details are read before the transaction opens. `analyzeBranch` still reads inside it (plugin
    // config, related entries), because those reads belong to the item writes they feed.
    const slug =
      detailsHaveChanged && name
        ? await commonService.getSlug({
            query: name,
          })
        : currentNavigation.slug;
    const navigationsToRename = detailsHaveChanged
      ? await Promise.all(
          [defaultLocale, ...restLocale].map((locale) =>
            repository.findOne({
              filters: { documentId: currentNavigation.documentId },
              locale,
            })
          )
        )
      : [];

    // The details and every item are written in one transaction, so a failure anywhere (a database
    // error, or a lifecycle hook that throws) rolls the whole save back instead of leaving half of it.
    const actionType = await context.strapi.db.transaction(async () => {
      for (const navigation of navigationsToRename) {
        await repository.save({
          documentId: navigation.documentId,
          id: navigation.id,
          slug,
          locale: navigation.locale,
          name,
          visible,
        });
      }

      return prepareAuditLog(
        await commonService.analyzeBranch({
          navigationItems: items ?? [],
          masterEntity: currentNavigation,
          prevAction: {},
          strictMode,
        })
      );
    });

    // Committed from here on. Each listener is logged on its own, so one failing does not skip the other.
    const failedMessage = (listener: string) =>
      `Navigation "${payload.documentId}" was saved, but ${listener} failed`;

    await logIfFails(context.strapi, failedMessage('the audit log'), async () => {
      const newEntity = await this.getById({ documentId: currentNavigation.documentId });

      sendAuditLog(auditLog, 'onChangeNavigation', {
        actionType,
        oldEntity: currentNavigationAsDTO,
        newEntity,
      });
    });

    await logIfFails(context.strapi, failedMessage('the entry.update event'), async () =>
      commonService.emitEvent({
        entity: await repository.findOne({
          filters: { documentId: payload.documentId },
          populate: '*',
        }),
        event: 'entry.update',
        uid: masterModel.uid,
      })
    );

    return await this.getById({
      documentId: payload.documentId,
      locale: payload.locale,
      populate: ['related'],
    });
  },

  async delete({ auditLog, documentId }: DeleteInput): Promise<void> {
    const navigationRepository = getNavigationRepository(context);
    const navigationItemRepository = getNavigationItemRepository(context);

    const navigationAsDTO = await this.getById({ documentId });

    const navigation = await navigationRepository.findOne({
      filters: { documentId },
      populate: '*',
    });
    const allNavigations = await navigationRepository.find({
      filters: { documentId: navigation.documentId },
      locale: '*',
      populate: '*',
    });
    const masterIds = allNavigations.map(({ id }: NavigationDBSchema) => id);

    // TODO: remove when cascade deletion is present
    // NOTE: Delete many with relation `where` crashes ORM
    const itemDocumentIds =
      masterIds.length < 1
        ? []
        : await navigationItemRepository
            .findForMasterIds(masterIds)
            .then((_: Array<NavigationItemDBSchema>) =>
              _.reduce<Array<string>>((acc, { documentId }) => {
                if (documentId) {
                  acc.push(documentId);
                }

                return acc;
              }, [])
            );

    // The items and the navigation go in one transaction, so a failed delete does not leave a
    // navigation that lost only some of its items.
    await context.strapi.db.transaction(async () => {
      await navigationItemRepository.removeForIds(itemDocumentIds);
      await navigationRepository.remove({ documentId: navigation.documentId, locale: '*' });
    });

    await logIfFails(
      context.strapi,
      `Navigation "${documentId}" was deleted, but the audit log failed`,
      () =>
        sendAuditLog(auditLog, 'onNavigationDeletion', {
          entity: navigationAsDTO,
          actionType: 'DELETE',
        })
    );
  },

  async restart(): Promise<void> {
    context.strapi.reload.isWatching = false;

    setImmediate(() => context.strapi.reload());
  },

  async restoreConfig(): Promise<void> {
    console.log('restore');
    const commonService = getPluginService(context, 'common');

    const pluginStore = await commonService.getPluginStore();
    await pluginStore.delete({ key: 'config' });
    await commonService.setDefaultConfig();
  },

  async refreshNavigationLocale(newLocale?: string): Promise<void> {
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

    // One transaction, one save after another: the new locale is added to every navigation or to
    // none, and a failed save stops the rest instead of racing them on a finished transaction.
    await context.strapi.db.transaction(async () => {
      for (const { name, visible, slug, documentId } of navigations) {
        await repository.save({
          name,
          visible,
          locale: newLocale,
          slug,
          documentId,
        });
      }
    });
  },

  async updateConfig({ config: newConfig }: UpdateConfigInput): Promise<void> {
    const commonService = getPluginService(context, 'common');

    const pluginStore = await commonService.getPluginStore();

    const config = await pluginStore
      .get({
        key: 'config',
      })
      .then(DynamicSchemas.configSchema.parse);

    validateAdditionalFields(newConfig.additionalFields);

    await pluginStore.set({ key: 'config', value: newConfig });

    const removedFields = differenceBy(
      config.additionalFields,
      newConfig.additionalFields,
      'name'
    ).reduce<NavigationItemCustomField[]>((acc, field) => {
      if (typeof field === 'string') {
        return acc;
      }

      acc.push(field);

      return acc;
    }, []);

    if (!isEmpty(removedFields)) {
      await commonService.pruneCustomFields({ removedFields });
    }
  },

  async fillFromOtherLocale({
    auditLog,
    source,
    target,
    documentId,
  }: FillFromOtherLocaleInput): Promise<NavigationDBSchema> {
    const targetEntity = await this.getById({ documentId, locale: target });

    await this.i18nNavigationContentsCopy({
      source: await this.getById({ documentId, locale: source, populate: ['related'] }),
      target: targetEntity,
    });

    const newEntity = await this.getById({ documentId, locale: target, populate: ['related'] });

    await logIfFails(
      context.strapi,
      `Navigation "${documentId}" was copied to "${target}", but the audit log failed`,
      () =>
        sendAuditLog(auditLog, 'onChangeNavigation', {
          actionType: 'UPDATE',
          oldEntity: targetEntity,
          newEntity,
        })
    );

    return newEntity;
  },

  async i18nNavigationContentsCopy({
    source,
    target,
  }: I18nNavigationContentsCopyInput): Promise<void> {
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
      strapi,
      entities,
    });

    const masterEntity = await navigationRepository.findOne({
      filters: { documentId: target.documentId },
      locale: target.locale,
      populate: '*',
    });
    const navigationItems = await Promise.all(sourceItems.map(itemProcessor));

    // A copy that fails halfway would leave the target non-empty, and the check above would then
    // reject every retry. One transaction keeps the target empty unless the whole copy succeeds.
    await context.strapi.db.transaction(() =>
      commonService.createBranch({
        action: { create: true },
        masterEntity,
        navigationItems,
        parentItem: undefined,
      })
    );
  },

  async readNavigationItemFromLocale({
    path,
    source,
    target,
  }: ReadNavigationItemFromLocaleInput): Promise<ReadNavigationItemFromLocaleSchema> {
    const sourceNavigation = await this.getById({ documentId: source });
    const targetNavigation = await this.getById({ documentId: target });

    if (!sourceNavigation) {
      throw new errors.NotFoundError('Unable to find source navigation for specified query');
    }

    if (!targetNavigation) {
      throw new errors.NotFoundError('Unable to find target navigation for specified query');
    }

    const requiredFields = [
      'path',
      'related',
      'type',
      'uiRouterKey',
      'title',
      'externalPath',
    ] as const;
    const structurePath = path.split('.').map((p) => parseInt(p, 10));

    if (!structurePath.some(Number.isNaN) || !structurePath.length) {
      new InvalidParamNavigationError('Path is invalid');
    }

    let result = get(
      sourceNavigation.items,
      intercalate<string, string>('items', structurePath.map(toString))
    );

    if (!result) {
      throw new errors.NotFoundError('Unable to find navigation item');
    }

    return readNavigationItemFromLocaleSchema.parse(pick(result, requiredFields));
  },

  async getContentTypeItems({
    query,
    uid,
  }: GetContentTypeItemsInput): Promise<{ documentId: string }[]> {
    const commonService = getPluginService(context, 'common');
    const pluginStore = await commonService.getPluginStore();
    const config = await pluginStore.get({ key: 'config' }).then(DynamicSchemas.configSchema.parse);
    const where: Record<string, any> = {
      publishedAt: {
        $notNull: true,
      },
    };
    const contentType = get(context.strapi.contentTypes, uid);
    const { draftAndPublish } = contentType.options;

    const repository = getGenericRepository(context, uid as UID.ContentType);

    try {
      const contentTypeItems = await repository.findMany(
        where,
        config.contentTypesPopulate[uid] || [],
        draftAndPublish ? 'published' : undefined,
        query.locale as string | undefined
      );

      return contentTypeItems;
    } catch (err) {
      console.error(err);

      return [];
    }
  },

  async purgeNavigationCache(documentId: string, clearLocalisations?: boolean) {
    const navigationRepository = getNavigationRepository(context);
    const entity = await navigationRepository.findOne({ filters: { documentId } });

    if (!entity) {
      throw new errors.NotFoundError('Navigation is not defined');
    }

    const mapToRegExp = (documentId: string) => new RegExp(`/api/navigation/render/${documentId}`);

    let regexps = [mapToRegExp(entity.documentId)];

    if (clearLocalisations) {
      const navigations = await navigationRepository.find({
        filters: {
          documentId: entity.documentId,
        },
      });

      regexps = navigations.map(({ documentId }: NavigationDBSchema) => mapToRegExp(documentId));
    }

    const restCachePlugin = strapi.plugin('rest-cache');
    const cacheStore = restCachePlugin.service('cacheStore');

    regexps.push(mapToRegExp(documentId));

    await cacheStore.clearByRegexp(regexps);

    return { success: true };
  },

  async purgeNavigationsCache() {
    const restCachePlugin = strapi.plugin('rest-cache');
    const cacheStore = restCachePlugin.service('cacheStore');

    const regex = new RegExp('/api/navigation/render(.*)');

    await cacheStore.clearByRegexp([regex]);

    return { success: true };
  },
});

export default adminService;
