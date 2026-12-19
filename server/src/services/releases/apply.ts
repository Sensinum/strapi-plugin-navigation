import { Core, UID } from '@strapi/strapi';
import slugify from '@sindresorhus/slugify';

import { navigationItemCountMax } from '../../utils/path';
import { getGenericRepository } from '../../repositories';
import { SnapshotTreeItem, snapshotRecordSchema } from '../../schemas';
import { getCacheStatus } from '../admin/utils';
import { getPluginService } from '../../utils';
import {
  NAVIGATION_ITEM_UID,
  NAVIGATION_UID,
  SNAPSHOT_UID,
  countNavigationItem,
  stripEditorFlags,
} from './payload';

const documents = (strapi: Core.Strapi, uid: string): any => strapi.documents(uid as never);

const parseSnapshot = (value: unknown) => (value ? snapshotRecordSchema.parse(value) : null);

export const applyPublishedSnapshot = async (
  context: { strapi: Core.Strapi },
  { documentId, locale }: { documentId: string; locale: string },
  { reportLiveChange = true }: { reportLiveChange?: boolean } = {}
) => {
  const snapshot = parseSnapshot(
    await documents(context.strapi, SNAPSHOT_UID).findOne({
      documentId,
      locale,
      status: 'published',
    })
  );

  if (!snapshot) {
    throw new Error(`Published navigation snapshot ${documentId} (${locale}) was not found`);
  }

  const name = snapshot.name || snapshot.payload?.name || 'Navigation';
  const visible = Boolean(snapshot.payload?.visible);
  const slug = snapshot.payload?.slug || slugify(name);
  const items = stripEditorFlags(snapshot.payload?.items ?? []);

  let navigationDocumentId = snapshot.navigationDocumentId || undefined;
  let navigation: { id: number; documentId: string; locale?: string };

  if (!navigationDocumentId) {
    navigation = (await documents(context.strapi, NAVIGATION_UID).create({
      locale,
      data: { name, slug, visible },
    })) as { id: number; documentId: string; locale?: string };
    navigationDocumentId = navigation.documentId;

    await context.strapi.db.query(SNAPSHOT_UID).updateMany({
      where: { documentId },
      data: { navigationDocumentId },
    });
  } else {
    navigation = (await documents(context.strapi, NAVIGATION_UID).update({
      documentId: navigationDocumentId,
      locale,
      data: { name, slug, visible },
    })) as { id: number; documentId: string; locale?: string };
  }

  const liveItems = (await documents(context.strapi, NAVIGATION_ITEM_UID).findMany({
    filters: { master: { id: navigation.id } },
    locale,
    populate: ['parent'],
    limit: Number.MAX_SAFE_INTEGER,
  })) as Array<{ documentId: string; parent?: { documentId?: string } | null }>;

  const liveIds = new Set(liveItems.map((item) => item.documentId));
  const written = await writeItemTree(context, {
    items,
    locale,
    masterId: navigation.id,
    liveIds,
    walk: { count: 0 },
  });
  const kept = new Set(collectWrittenIds(written));

  await deleteMissingItems(
    context,
    liveItems.filter((item) => !kept.has(item.documentId)),
    locale
  );

  await context.strapi.db.query(SNAPSHOT_UID).updateMany({
    where: { documentId, locale },
    data: {
      name,
      navigationDocumentId,
      payload: { name, slug, visible, items: written },
    },
  });

  if (reportLiveChange) {
    await reportLiveNavigationChange(context, {
      documentId: navigation.documentId,
      locale,
    });
  }

  return { documentId: navigation.documentId, locale };
};

export const hidePublishedNavigation = async (
  context: { strapi: Core.Strapi },
  { documentId, locale }: { documentId: string; locale: string },
  { reportLiveChange = true }: { reportLiveChange?: boolean } = {}
) => {
  const snapshot = parseSnapshot(
    await documents(context.strapi, SNAPSHOT_UID).findOne({
      documentId,
      locale,
    })
  );

  if (!snapshot?.navigationDocumentId) {
    return;
  }

  const liveNavigation = (await documents(context.strapi, NAVIGATION_UID).findOne({
    documentId: snapshot.navigationDocumentId,
    locale,
  })) as { documentId?: string } | null;

  if (!liveNavigation?.documentId) {
    return;
  }

  await documents(context.strapi, NAVIGATION_UID).update({
    documentId: liveNavigation.documentId,
    locale,
    data: { visible: false },
  });

  if (reportLiveChange) {
    await reportLiveNavigationChange(context, {
      documentId: liveNavigation.documentId,
      locale,
    });
  }

  return { documentId: liveNavigation.documentId, locale };
};

const resolveRelated = async (
  context: { strapi: Core.Strapi },
  related: unknown,
  locale: string
) => {
  const value = related as { documentId?: string; __type?: string } | null | undefined;

  if (!value?.__type) {
    return undefined;
  }

  const repository = getGenericRepository(context, value.__type as UID.ContentType);
  const entity = value.documentId
    ? await repository.findById(value.documentId, undefined, undefined, { locale })
    : await repository.findFirst(undefined, undefined, { locale });

  return entity ? { ...entity, __type: value.__type } : undefined;
};

const writeItemTree = async (
  context: { strapi: Core.Strapi },
  {
    items,
    locale,
    masterId,
    parentId,
    liveIds,
    walk,
  }: {
    items: SnapshotTreeItem[];
    locale: string;
    masterId: number;
    parentId?: number;
    liveIds: Set<string>;
    walk: { count: number };
  }
): Promise<SnapshotTreeItem[]> => {
  const written: SnapshotTreeItem[] = [];

  for (const item of items) {
    countNavigationItem(walk);
    const {
      items: children,
      updated: _updated,
      removed: _removed,
      parent: _parent,
      master: _master,
      id: _id,
      documentId: _documentId,
      ...fields
    } = item;
    const data = {
      ...fields,
      master: masterId,
      parent: parentId ?? null,
      related: await resolveRelated(context, fields.related, locale),
    };
    const exists = typeof item.documentId === 'string' && liveIds.has(item.documentId);
    const saved = exists
      ? await documents(context.strapi, NAVIGATION_ITEM_UID).update({
          documentId: item.documentId as string,
          locale,
          data,
        })
      : await documents(context.strapi, NAVIGATION_ITEM_UID).create({
          locale,
          data,
        });

    const nextChildren = children?.length
      ? await writeItemTree(context, {
          items: children,
          locale,
          masterId,
          parentId: saved.id,
          liveIds,
          walk,
        })
      : [];

    written.push({
      ...fields,
      id: saved.id,
      documentId: saved.documentId,
      ...(nextChildren.length ? { items: nextChildren } : {}),
    });
  }

  return written;
};

const collectWrittenIds = (items: SnapshotTreeItem[]): string[] =>
  items.flatMap((item) => [
    ...(typeof item.documentId === 'string' ? [item.documentId] : []),
    ...collectWrittenIds(item.items ?? []),
  ]);

const deleteMissingItems = async (
  context: { strapi: Core.Strapi },
  items: Array<{ documentId: string; parent?: { documentId?: string } | null }>,
  locale: string
) => {
  const itemsToDelete = [...items];

  if (itemsToDelete.length > navigationItemCountMax) {
    throw new Error(`Navigation item walk exceeded ${navigationItemCountMax} items`);
  }

  while (itemsToDelete.length) {
    const leafIndex = itemsToDelete.findIndex(
      (item) => !itemsToDelete.some((other) => other.parent?.documentId === item.documentId)
    );
    const index = leafIndex === -1 ? 0 : leafIndex;
    const [leaf] = itemsToDelete.splice(index, 1);

    await documents(context.strapi, NAVIGATION_ITEM_UID).delete({
      documentId: leaf.documentId,
      locale,
    });
  }
};

export const reportLiveNavigationChange = async (
  context: { strapi: Core.Strapi },
  navigation: unknown
) => {
  const common = getPluginService(context, 'common');

  await common.emitEvent({
    entity: navigation,
    event: 'entry.update',
    uid: NAVIGATION_UID,
  });

  const cache = await getCacheStatus(context);

  if (!cache.enabled || !cache.hasCachePlugin) {
    return;
  }

  const restCachePlugin = context.strapi.plugin('rest-cache');

  await restCachePlugin.service('cacheStore').clearByRegexp([/\/api\/navigation\/render(.*)/]);
};
