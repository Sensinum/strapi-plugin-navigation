import * as z from 'zod';

export type SnapshotTreeItem = {
  id?: number;
  documentId?: string;
  title?: string;
  type?: string;
  path?: string | null;
  removed?: boolean;
  updated?: boolean;
  related?: unknown;
  parent?: unknown;
  items?: SnapshotTreeItem[];
  [key: string]: unknown;
};

export const snapshotTreeItemSchema: z.ZodType<SnapshotTreeItem> = z.lazy(() =>
  z
    .object({
      id: z.number().optional(),
      documentId: z.string().optional(),
      title: z.string().optional(),
      type: z.string().optional(),
      path: z.string().nullable().optional(),
      removed: z.boolean().optional(),
      updated: z.boolean().optional(),
      related: z.unknown().optional(),
      parent: z.unknown().optional(),
      items: z.array(snapshotTreeItemSchema).optional(),
    })
    .loose()
);

export const snapshotPayloadSchema = z.object({
  name: z.string().optional(),
  slug: z.string().optional(),
  visible: z.boolean().optional(),
  items: z.array(snapshotTreeItemSchema).optional(),
});

export const snapshotRecordSchema = z.object({
  id: z.number(),
  documentId: z.string(),
  locale: z.string(),
  name: z.string(),
  navigationDocumentId: z.string().nullable().optional(),
  payload: snapshotPayloadSchema.optional(),
});

export const snapshotViewSchema = z.object({
  id: z.number(),
  documentId: z.string(),
  name: z.string(),
  slug: z.string(),
  locale: z.string(),
  visible: z.boolean(),
  items: z.array(snapshotTreeItemSchema),
  hasPublishedVersion: z.boolean(),
});

export const navigationViewSchema = snapshotViewSchema.extend({
  items: z.array(snapshotTreeItemSchema).optional(),
  hasPublishedVersion: z.boolean().optional(),
});

export type SnapshotPayload = z.infer<typeof snapshotPayloadSchema>;
export type SnapshotRecord = z.infer<typeof snapshotRecordSchema>;
export type SnapshotView = z.infer<typeof snapshotViewSchema>;
export type NavigationView = z.infer<typeof navigationViewSchema>;
