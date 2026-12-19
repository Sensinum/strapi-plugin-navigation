import navigationSnapshot from '../../src/content-types/navigation-snapshot/schema';

describe('Navigation snapshot content type', () => {
  it('is a hidden localized draft-and-publish collection named Navigation', () => {
    expect(navigationSnapshot).toMatchObject({
      info: {
        singularName: 'navigation-snapshot',
        pluralName: 'navigation-snapshots',
        displayName: 'Navigation',
      },
      options: {
        draftAndPublish: true,
      },
      pluginOptions: {
        'content-manager': { visible: false, mainField: 'name' },
        'content-type-builder': { visible: false },
        i18n: { localized: true },
      },
      attributes: {
        name: { type: 'string', required: true },
        navigationDocumentId: {
          type: 'string',
          pluginOptions: { i18n: { localized: false } },
        },
        payload: { type: 'json', required: true },
      },
    });
  });
});
