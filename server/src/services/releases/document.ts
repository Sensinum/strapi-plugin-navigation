import { Core } from '@strapi/strapi';
import slugify from '@sindresorhus/slugify';

import {
  SnapshotRecord,
  SnapshotView,
  snapshotRecordSchema,
  snapshotViewSchema,
} from '../../schemas';

export const docs = (strapi: Core.Strapi, uid: string): any => strapi.documents(uid as never);

export const parseSnapshot = (value: unknown) => snapshotRecordSchema.parse(value);

export const parseSnapshots = (value: unknown) => snapshotRecordSchema.array().parse(value ?? []);

export const toView = (snapshot: SnapshotRecord, hasPublishedVersion: boolean): SnapshotView =>
  snapshotViewSchema.parse({
    id: snapshot.id,
    documentId: snapshot.documentId,
    name: snapshot.name,
    slug: snapshot.payload?.slug || slugify(snapshot.name || 'navigation'),
    locale: snapshot.locale,
    visible: Boolean(snapshot.payload?.visible),
    items: snapshot.payload?.items ?? [],
    hasPublishedVersion,
  });
