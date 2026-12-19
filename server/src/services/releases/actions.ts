import { Core } from '@strapi/strapi';

import { InvalidParamNavigationError } from '../../app-errors';
import type {
  AttachToReleaseInput,
  CreateReleaseInput,
  DiscardInput,
  PublishInput,
} from '../admin/types';
import { SnapshotTreeItem } from '../../schemas';
import { getPluginService } from '../../utils';
import {
  applyPublishedSnapshot,
  hidePublishedNavigation,
  reportLiveNavigationChange,
} from './apply';
import { docs, parseSnapshot, parseSnapshots, toView } from './document';
import {
  NAVIGATION_UID,
  RELEASE_UID,
  SNAPSHOT_UID,
  buildReleaseCreateBody,
  isNavigationReleasesActive,
  nestNavigationItems,
  payloadsDiffer,
  publishPendingInTransaction,
} from './payload';

export const navigationReleasesActive = async (context: { strapi: Core.Strapi }) => {
  if (!context.strapi.plugin('content-releases')) {
    return false;
  }

  const store = await getPluginService(context, 'common').getPluginStore();
  const config = (await store.get({ key: 'config' })) as { contentReleases?: boolean } | null;

  return isNavigationReleasesActive({
    enabled: config?.contentReleases === true,
    contentReleasesPluginLoaded: true,
  });
};

export const contentReleasesAvailable = (context: { strapi: Core.Strapi }) =>
  Boolean(context.strapi.plugin('content-releases'));

const assertReleasesActive = async (context: { strapi: Core.Strapi }) => {
  if (!(await navigationReleasesActive(context))) {
    throw new InvalidParamNavigationError('Content Releases are not enabled');
  }
};

export const readSnapshotNavigation = async (
  context: { strapi: Core.Strapi },
  { documentId, locale }: { documentId: string; locale?: string }
) => {
  const { defaultLocale } = await getPluginService(context, 'common').readLocale();
  const resolvedLocale = locale || defaultLocale;
  const draftValue = await docs(context.strapi, SNAPSHOT_UID).findOne({
    documentId,
    locale: resolvedLocale,
    status: 'draft',
  });
  const draft = draftValue ? parseSnapshot(draftValue) : null;

  if (!draft) {
    throw new InvalidParamNavigationError(`Navigation snapshot ${documentId} was not found`);
  }

  const published = await docs(context.strapi, SNAPSHOT_UID).findOne({
    documentId,
    locale: resolvedLocale,
    status: 'published',
  });

  return toView({ ...draft, locale: resolvedLocale }, Boolean(published));
};

export const publishSnapshotNavigation = async (
  context: { strapi: Core.Strapi },
  { documentId, locale }: PublishInput
) => {
  await assertReleasesActive(context);
  await docs(context.strapi, SNAPSHOT_UID).publish({ documentId, locale });

  return readSnapshotNavigation(context, { documentId, locale });
};

export const discardSnapshotNavigation = async (
  context: { strapi: Core.Strapi },
  { documentId, locale }: DiscardInput
) => {
  await assertReleasesActive(context);
  const published = await docs(context.strapi, SNAPSHOT_UID).findOne({
    documentId,
    locale,
    status: 'published',
  });

  if (!published) {
    throw new InvalidParamNavigationError('Discard is available after the first publish');
  }

  await docs(context.strapi, SNAPSHOT_UID).discardDraft({ documentId, locale });

  return readSnapshotNavigation(context, { documentId, locale });
};

const snapshotFieldsFromNavigation = (navigation: {
  name: string;
  slug: string;
  visible: boolean;
  documentId: string;
  items?: SnapshotTreeItem[];
}) => ({
  name: navigation.name,
  navigationDocumentId: navigation.documentId,
  payload: {
    name: navigation.name,
    slug: navigation.slug,
    visible: navigation.visible,
    items: nestNavigationItems(navigation.items ?? []).map(keepRelationShape),
  },
});

const keepRelationShape = (item: SnapshotTreeItem): SnapshotTreeItem => {
  const relatedRecord = Array.isArray(item.related) ? item.related[0] : item.related;

  return {
    ...item,
    related: relatedRecord,
    items: item.items?.map(keepRelationShape),
  };
};

export const backfillSnapshotsFromLive = async (context: { strapi: Core.Strapi }) => {
  const navigations = (await docs(context.strapi, NAVIGATION_UID).findMany({
    locale: '*',
    populate: ['items', 'items.parent', 'items.related', 'items.audience'],
    limit: Number.MAX_SAFE_INTEGER,
  })) as Array<{
    documentId: string;
    locale: string;
    name: string;
    slug: string;
    visible: boolean;
    items?: SnapshotTreeItem[];
  }>;
  const grouped = new Map<string, typeof navigations>();

  for (const navigation of navigations) {
    const group = grouped.get(navigation.documentId) ?? [];
    group.push(navigation);
    grouped.set(navigation.documentId, group);
  }

  for (const [navigationDocumentId, locales] of grouped) {
    await context.strapi.db.transaction(async () => {
      const existing = parseSnapshots(
        await docs(context.strapi, SNAPSHOT_UID).findMany({
          filters: { navigationDocumentId },
          status: 'draft',
          locale: '*',
          limit: locales.length,
        })
      );
      const seededLocales = new Set(existing.map((entry) => entry.locale));
      const missing = locales.filter(
        (localeNavigation) => !seededLocales.has(localeNavigation.locale)
      );

      if (!missing.length) {
        return;
      }

      const snapshotDocumentId = existing[0]?.documentId;
      let documentId = snapshotDocumentId;

      if (!documentId) {
        const created = parseSnapshot({
          ...(await docs(context.strapi, SNAPSHOT_UID).create({
            locale: missing[0].locale,
            data: snapshotFieldsFromNavigation(missing[0]),
          })),
          locale: missing[0].locale,
          name: missing[0].name,
          payload: snapshotFieldsFromNavigation(missing[0]).payload,
        });

        documentId = created.documentId;
        missing.shift();
      }

      for (const localeNavigation of missing) {
        await docs(context.strapi, SNAPSHOT_UID).update({
          documentId,
          locale: localeNavigation.locale,
          data: snapshotFieldsFromNavigation(localeNavigation),
        });
      }

      const localesToPublish = existing.length ? missing : locales;

      for (const localeNavigation of localesToPublish) {
        await docs(context.strapi, SNAPSHOT_UID).publish({
          documentId,
          locale: localeNavigation.locale,
        });
      }
    });
  }
};

const findPendingSnapshots = async (context: { strapi: Core.Strapi }) => {
  const drafts = parseSnapshots(
    await docs(context.strapi, SNAPSHOT_UID).findMany({
      locale: '*',
      status: 'draft',
      limit: Number.MAX_SAFE_INTEGER,
    })
  );
  const published = parseSnapshots(
    await docs(context.strapi, SNAPSHOT_UID).findMany({
      locale: '*',
      status: 'published',
      limit: Number.MAX_SAFE_INTEGER,
    })
  );

  return drafts
    .filter((draft) =>
      payloadsDiffer(
        published.find(
          (entry) => entry.documentId === draft.documentId && entry.locale === draft.locale
        ),
        draft
      )
    )
    .map((draft) => ({ documentId: draft.documentId, locale: draft.locale }));
};

export const transitionReleasesConfig = async (
  context: { strapi: Core.Strapi },
  {
    previousEnabled,
    nextEnabled,
    persist,
  }: {
    previousEnabled: boolean;
    nextEnabled: boolean;
    persist: () => Promise<void>;
  }
) => {
  if (!contentReleasesAvailable(context)) {
    await persist();
    return;
  }

  if (!previousEnabled && nextEnabled) {
    await backfillSnapshotsFromLive(context);
    await persist();
    return;
  }

  if (previousEnabled && !nextEnabled) {
    const pending = await findPendingSnapshots(context);

    await publishPendingInTransaction({
      pending,
      publish: async (entry) => {
        await docs(context.strapi, SNAPSHOT_UID).publish(entry);
      },
      transaction: (run) => context.strapi.db.transaction(run),
      persistDisabledConfig: persist,
    });
    return;
  }

  await persist();
};

export const listPlannedReleases = async (context: { strapi: Core.Strapi }) => {
  await assertReleasesActive(context);

  return context.strapi.db.query(RELEASE_UID).findMany({
    where: {
      releasedAt: { $null: true },
      status: { $in: ['empty', 'ready', 'blocked'] },
    },
    select: ['id', 'name', 'scheduledAt', 'timezone', 'status'],
    orderBy: { updatedAt: 'desc' },
  });
};

const releaseServices = (context: { strapi: Core.Strapi }) => {
  const releases = context.strapi.plugin('content-releases');

  return {
    release: releases.service('release'),
    action: releases.service('release-action'),
  };
};

const attachReleaseAction = async (
  context: { strapi: Core.Strapi },
  { releaseId, documentId, locale }: AttachToReleaseInput
) => {
  const { action, release } = releaseServices(context);

  await action.create(releaseId, {
    type: 'publish',
    contentType: SNAPSHOT_UID,
    entryDocumentId: documentId,
    locale,
  });

  if (typeof release.updateReleaseStatus === 'function') {
    await release.updateReleaseStatus(releaseId);
  }

  return { releaseId };
};

export const attachSnapshotToRelease = async (
  context: { strapi: Core.Strapi },
  input: AttachToReleaseInput
) => {
  await assertReleasesActive(context);

  return attachReleaseAction(context, input);
};

export const createReleaseForSnapshot = async (
  context: { strapi: Core.Strapi },
  input: CreateReleaseInput
) => {
  await assertReleasesActive(context);
  const releaseContentType = context.strapi.contentType(RELEASE_UID);
  const { release } = releaseServices(context);
  let scheduledReleaseId: number | undefined;

  try {
    return await context.strapi.db.transaction(async () => {
      const releaseRecord = await release.create(
        buildReleaseCreateBody({
          name: input.name,
          scheduledAt: input.scheduledAt,
          timezone: input.timezone,
          releaseCondition: input.releaseCondition,
          supportsReleaseCondition: Boolean(releaseContentType?.attributes?.releaseCondition),
        }),
        { user: input.user }
      );

      if (input.scheduledAt) {
        scheduledReleaseId = releaseRecord.id;
      }

      return attachReleaseAction(context, {
        releaseId: releaseRecord.id,
        documentId: input.documentId,
        locale: input.locale,
      });
    });
  } catch (error) {
    if (scheduledReleaseId !== undefined) {
      context.strapi.plugin('content-releases').service('scheduling').cancel(scheduledReleaseId);
    }

    throw error;
  }
};

export const registerSnapshotMiddleware = ({ strapi }: { strapi: Core.Strapi }) => {
  strapi.documents.use(async (middlewareContext, next) => {
    if (middlewareContext.uid !== SNAPSHOT_UID) {
      return next();
    }

    if (middlewareContext.action !== 'publish' && middlewareContext.action !== 'unpublish') {
      return next();
    }

    if (!(await navigationReleasesActive({ strapi }))) {
      return next();
    }

    const documentId = middlewareContext.params?.documentId as string | undefined;
    const locale = middlewareContext.params?.locale as string | string[] | undefined;
    const liveChanges: Array<{ documentId: string; locale: string }> = [];

    const result = await strapi.db.transaction(async ({ onCommit }) => {
      const published = await next();

      if (!documentId) {
        return published;
      }

      const locales = Array.isArray(locale)
        ? locale
        : locale && locale !== '*'
          ? [locale]
          : parseSnapshots(
              await docs(strapi, SNAPSHOT_UID).findMany({
                filters: { documentId },
                locale: '*',
                status: middlewareContext.action === 'publish' ? 'published' : 'draft',
              })
            ).map((entry) => entry.locale);

      for (const entryLocale of locales) {
        const live =
          middlewareContext.action === 'publish'
            ? await applyPublishedSnapshot(
                { strapi },
                { documentId, locale: entryLocale },
                { reportLiveChange: false }
              )
            : await hidePublishedNavigation(
                { strapi },
                { documentId, locale: entryLocale },
                { reportLiveChange: false }
              );

        if (live) {
          liveChanges.push(live);
        }
      }

      onCommit?.(() => {
        for (const change of liveChanges) {
          void reportLiveNavigationChange({ strapi }, change);
        }
      });

      return published;
    });

    return result;
  });
};
