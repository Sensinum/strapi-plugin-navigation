export default {
  collectionName: 'navigation_snapshots',
  info: {
    singularName: 'navigation-snapshot',
    pluralName: 'navigation-snapshots',
    displayName: 'Navigation',
    name: 'navigation-snapshot',
  },
  options: {
    draftAndPublish: true,
    comment: 'Draft navigation published through Content Releases',
  },
  pluginOptions: {
    'content-manager': {
      visible: false,
      mainField: 'name',
    },
    'content-type-builder': {
      visible: false,
    },
    i18n: {
      localized: true,
    },
  },
  attributes: {
    name: {
      type: 'string',
      required: true,
      configurable: false,
    },
    navigationDocumentId: {
      type: 'string',
      configurable: false,
      pluginOptions: {
        i18n: {
          localized: false,
        },
      },
    },
    payload: {
      type: 'json',
      required: true,
      configurable: false,
    },
  },
};
