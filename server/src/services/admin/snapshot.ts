import { Core } from '@strapi/strapi';
import slugify from '@sindresorhus/slugify';

import { FillNavigationError, InvalidParamNavigationError } from '../../app-errors';
import { SnapshotTreeItem } from '../../schemas';
import { getPluginService } from '../../utils';
import { reportLiveNavigationChange } from '../releases/apply';
import { docs, parseSnapshot, parseSnapshots, toView } from '../releases/document';
import { readSnapshotNavigation } from '../releases/actions';
import {
  NAVIGATION_ITEM_UID,
  NAVIGATION_UID,
  SNAPSHOT_UID,
  assertDistinctSiblingPaths,
  cloneItemsForAnotherLocale,
  ensureItemIdentities,
  stripEditorFlags,
} from '../releases/payload';
import type { NavigationEditor } from './editor';

export const snapshotNavigationEditor = (context: { strapi: Core.Strapi }): NavigationEditor => {
  const editor: NavigationEditor = {
    async get() {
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
      const publishedKeys = new Set(
        published.map((entry) => `${entry.documentId}:${entry.locale}`)
      );

      return drafts.map((draft) =>
        toView(draft, publishedKeys.has(`${draft.documentId}:${draft.locale}`))
      );
    },

    getById({ documentId, locale }) {
      return readSnapshotNavigation(context, { documentId, locale });
    },

    async post({ payload }) {
      const { name, visible } = payload;
      const { defaultLocale, restLocale } = await getPluginService(context, 'common').readLocale();
      const snapshotPayload = {
        name,
        slug: slugify(name),
        visible,
        items: [] as SnapshotTreeItem[],
      };
      const created = parseSnapshot({
        ...(await docs(context.strapi, SNAPSHOT_UID).create({
          locale: defaultLocale,
          data: { name, payload: snapshotPayload },
        })),
        locale: defaultLocale,
        name,
        payload: snapshotPayload,
      });

      for (const locale of restLocale) {
        await docs(context.strapi, SNAPSHOT_UID).update({
          documentId: created.documentId,
          locale,
          data: { name, payload: snapshotPayload },
        });
      }

      return toView({ ...created, locale: defaultLocale, name, payload: snapshotPayload }, false);
    },

    async put({ payload }) {
      const { defaultLocale } = await getPluginService(context, 'common').readLocale();
      const locale = payload.locale || defaultLocale;
      const currentValue = await docs(context.strapi, SNAPSHOT_UID).findOne({
        documentId: payload.documentId,
        locale,
        status: 'draft',
      });
      const current = currentValue ? parseSnapshot(currentValue) : null;

      if (!current) {
        throw new InvalidParamNavigationError(
          `Navigation snapshot ${payload.documentId} was not found`
        );
      }

      const name = payload.name || current.name;
      const slug = name !== current.name ? slugify(name) : current.payload?.slug || slugify(name);
      const { items } = ensureItemIdentities(
        stripEditorFlags(payload.items ?? current.payload?.items ?? [])
      );

      assertDistinctSiblingPaths(items);
      const nextPayload = {
        name,
        slug,
        visible: payload.visible ?? Boolean(current.payload?.visible),
        items,
      };
      const updated = parseSnapshot({
        ...(await docs(context.strapi, SNAPSHOT_UID).update({
          documentId: payload.documentId,
          locale,
          data: { name, payload: nextPayload },
        })),
        locale,
        name,
        payload: nextPayload,
      });
      const published = await docs(context.strapi, SNAPSHOT_UID).findOne({
        documentId: payload.documentId,
        locale,
        status: 'published',
      });

      return toView({ ...updated, locale, name, payload: nextPayload }, Boolean(published));
    },

    async delete({ documentId }) {
      const drafts = parseSnapshots(
        await docs(context.strapi, SNAPSHOT_UID).findMany({
          filters: { documentId },
          locale: '*',
          status: 'draft',
        })
      );
      const navigationDocumentId = drafts.find(
        (row) => row.navigationDocumentId
      )?.navigationDocumentId;

      await context.strapi.db.transaction(async () => {
        if (navigationDocumentId) {
          const navigations = (await docs(context.strapi, NAVIGATION_UID).findMany({
            filters: { documentId: navigationDocumentId },
            locale: '*',
          })) as Array<{ id: number }>;
          const masterIds = navigations.map((navigation) => navigation.id);

          if (masterIds.length) {
            const items = (await docs(context.strapi, NAVIGATION_ITEM_UID).findMany({
              filters: { master: { id: { $in: masterIds } } },
              limit: Number.MAX_SAFE_INTEGER,
            })) as Array<{ documentId: string }>;

            for (const item of items) {
              await docs(context.strapi, NAVIGATION_ITEM_UID).delete({
                documentId: item.documentId,
              });
            }
          }

          await docs(context.strapi, NAVIGATION_UID).delete({
            documentId: navigationDocumentId,
            locale: '*',
          });
        }

        await docs(context.strapi, SNAPSHOT_UID).delete({ documentId, locale: '*' });
      });

      if (navigationDocumentId) {
        await reportLiveNavigationChange(context, { documentId: navigationDocumentId });
      }
    },

    async refreshNavigationLocale(newLocale) {
      if (!newLocale) {
        return;
      }

      const { defaultLocale } = await getPluginService(context, 'common').readLocale();
      const drafts = parseSnapshots(
        await docs(context.strapi, SNAPSHOT_UID).findMany({
          locale: defaultLocale,
          status: 'draft',
          limit: Number.MAX_SAFE_INTEGER,
        })
      );

      for (const draft of drafts) {
        await docs(context.strapi, SNAPSHOT_UID).update({
          documentId: draft.documentId,
          locale: newLocale,
          data: {
            name: draft.name,
            navigationDocumentId: draft.navigationDocumentId,
            payload: {
              name: draft.name,
              slug: draft.payload?.slug || slugify(draft.name),
              visible: Boolean(draft.payload?.visible),
              items: [],
            },
          },
        });
      }
    },

    async fillFromOtherLocale({ documentId, source, target }) {
      const sourceValue = await docs(context.strapi, SNAPSHOT_UID).findOne({
        documentId,
        locale: source,
        status: 'draft',
      });
      const targetValue = await docs(context.strapi, SNAPSHOT_UID).findOne({
        documentId,
        locale: target,
        status: 'draft',
      });
      const sourceDraft = sourceValue ? parseSnapshot(sourceValue) : null;
      const targetDraft = targetValue ? parseSnapshot(targetValue) : null;

      if (!sourceDraft?.payload?.items?.length) {
        throw new FillNavigationError('Source navigation is empty');
      }

      if (targetDraft?.payload?.items?.length) {
        throw new FillNavigationError('Current navigation is non-empty');
      }

      const { items } = ensureItemIdentities(
        cloneItemsForAnotherLocale(stripEditorFlags(sourceDraft.payload.items))
      );
      const payload = {
        name: targetDraft?.name || sourceDraft.name,
        slug: targetDraft?.payload?.slug || sourceDraft.payload.slug,
        visible: targetDraft?.payload?.visible ?? sourceDraft.payload.visible,
        items,
      };

      await docs(context.strapi, SNAPSHOT_UID).update({
        documentId,
        locale: target,
        data: { name: payload.name, payload },
      });

      return editor.getById({ documentId, locale: target });
    },
  };

  return editor;
};
