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
import { InvalidParamNavigationError } from '../../app-errors';
import { ConfigContentTypeDTO, NavigationPluginConfigDTO } from '../../dtos';
import {
  getAudienceRepository,
  getGenericRepository,
  getNavigationRepository,
} from '../../repositories';
import {
  DynamicSchemas,
  NavigationDBSchema,
  NavigationItemCustomField,
  NavigationView,
  ReadNavigationItemFromLocaleSchema,
  contentTypeFullSchema,
  readNavigationItemFromLocaleSchema,
} from '../../schemas';
import {
  ALLOWED_CONTENT_TYPES,
  CONTENT_TYPES_NAME_FIELDS_DEFAULTS,
  KIND_TYPES,
  RESTRICTED_CONTENT_TYPES,
  getPluginService,
  isContentTypeEligible,
  singularize,
  validateAdditionalFields,
} from '../../utils';
import {
  AttachToReleaseInput,
  ConfigInput,
  CreateReleaseInput,
  DeleteInput,
  DiscardInput,
  FillFromOtherLocaleInput,
  GetByIdInput,
  GetContentTypeItemsInput,
  GetInput,
  PostInput,
  PublishInput,
  PutInput,
  ReadNavigationItemFromLocaleInput,
  UpdateConfigInput,
} from './types';
import { getCacheStatus, intercalate } from './utils';
import { selectNavigationEditor } from './editor';
import {
  attachSnapshotToRelease,
  contentReleasesAvailable,
  createReleaseForSnapshot,
  discardSnapshotNavigation,
  listPlannedReleases,
  publishSnapshotNavigation,
  transitionReleasesConfig,
} from '../releases';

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
      contentReleases,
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
      contentReleases: Boolean(contentReleases),
      contentReleasesAvailable: contentReleasesAvailable(context),
      contentReleasesHasCondition: Boolean(
        context.strapi.contentType('plugin::content-releases.release')?.attributes?.releaseCondition
      ),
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

  async get(input: GetInput): Promise<NavigationView[]> {
    return (await selectNavigationEditor(context)).get(input);
  },

  async getById(input: GetByIdInput): Promise<NavigationView> {
    return (await selectNavigationEditor(context)).getById(input);
  },

  async post(input: PostInput): Promise<NavigationView> {
    return (await selectNavigationEditor(context)).post(input);
  },

  async put(input: PutInput): Promise<NavigationView> {
    return (await selectNavigationEditor(context)).put(input);
  },

  async delete(input: DeleteInput): Promise<void> {
    return (await selectNavigationEditor(context)).delete(input);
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

    return (await selectNavigationEditor(context)).refreshNavigationLocale(newLocale);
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

    await transitionReleasesConfig(context, {
      previousEnabled: config.contentReleases === true,
      nextEnabled: newConfig.contentReleases === true,
      persist: async () => {
        await pluginStore.set({ key: 'config', value: newConfig });
      },
    });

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

  async fillFromOtherLocale(input: FillFromOtherLocaleInput): Promise<NavigationView> {
    return (await selectNavigationEditor(context)).fillFromOtherLocale(input);
  },

  async readNavigationItemFromLocale({
    path,
    source,
    target,
  }: ReadNavigationItemFromLocaleInput): Promise<ReadNavigationItemFromLocaleSchema> {
    const editor = await selectNavigationEditor(context);
    const sourceNavigation = await editor.getById({ documentId: source });
    const targetNavigation = await editor.getById({ documentId: target });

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

  publish(input: PublishInput) {
    return publishSnapshotNavigation(context, input);
  },

  discard(input: DiscardInput) {
    return discardSnapshotNavigation(context, input);
  },

  listReleases() {
    return listPlannedReleases(context);
  },

  attachToRelease(input: AttachToReleaseInput) {
    return attachSnapshotToRelease(context, input);
  },

  createRelease(input: CreateReleaseInput) {
    return createReleaseForSnapshot(context, input);
  },
});

export default adminService;
