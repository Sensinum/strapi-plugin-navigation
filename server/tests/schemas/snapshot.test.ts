import { snapshotPayloadSchema, snapshotRecordSchema, snapshotViewSchema } from '../../src/schemas';

describe('snapshot schemas', () => {
  const item = {
    documentId: 'item-1',
    title: 'Home',
    related: { documentId: 'page-1', __type: 'api::page.page' },
    items: [{ documentId: 'item-2', title: 'Child' }],
  };

  it('keeps nested snapshot items and extra item fields', () => {
    expect(
      snapshotPayloadSchema.parse({
        name: 'Main',
        slug: 'main',
        visible: true,
        items: [item],
      })
    ).toEqual({
      name: 'Main',
      slug: 'main',
      visible: true,
      items: [item],
    });
  });

  it('parses a stored snapshot record', () => {
    expect(
      snapshotRecordSchema.parse({
        id: 1,
        documentId: 'snap',
        locale: 'en',
        name: 'Main',
        navigationDocumentId: 'nav-1',
        payload: { slug: 'main', visible: true, items: [item] },
        createdAt: '2026-01-01',
      })
    ).toEqual({
      id: 1,
      documentId: 'snap',
      locale: 'en',
      name: 'Main',
      navigationDocumentId: 'nav-1',
      payload: { slug: 'main', visible: true, items: [item] },
    });
  });

  it('parses the admin snapshot view', () => {
    expect(
      snapshotViewSchema.parse({
        id: 1,
        documentId: 'snap',
        name: 'Main',
        slug: 'main',
        locale: 'en',
        visible: true,
        items: [item],
        hasPublishedVersion: false,
      })
    ).toEqual({
      id: 1,
      documentId: 'snap',
      name: 'Main',
      slug: 'main',
      locale: 'en',
      visible: true,
      items: [item],
      hasPublishedVersion: false,
    });
  });

  it('rejects a snapshot view without a document id', () => {
    expect(() =>
      snapshotViewSchema.parse({
        id: 1,
        name: 'Main',
        slug: 'main',
        locale: 'en',
        visible: true,
        items: [],
        hasPublishedVersion: false,
      })
    ).toThrow();
  });
});
