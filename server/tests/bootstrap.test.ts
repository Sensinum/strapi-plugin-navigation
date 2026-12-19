import { Core } from '@strapi/strapi';

import bootstrap from '../src/bootstrap';
import { backfillSnapshotsFromLive, navigationReleasesActive } from '../src/services/releases';

jest.mock('../src/utils', () => ({
  ...jest.requireActual('../src/utils'),
  removeNavigationsWithoutDefaultLocale: jest.fn(),
}));

jest.mock('../src/config', () => ({
  configSetup: jest.fn(),
}));

jest.mock('../src/i18n', () => ({
  navigationSetup: jest.fn(),
}));

jest.mock('../src/permissions', () => ({
  setupPermissions: jest.fn(),
}));

jest.mock('../src/graphql', () => ({
  graphQLSetup: jest.fn(),
}));

jest.mock('../src/cache', () => ({
  setupCacheStrategy: jest.fn(),
}));

jest.mock('../src/services/releases', () => ({
  backfillSnapshotsFromLive: jest.fn(),
  navigationReleasesActive: jest.fn(),
}));

describe('bootstrap', () => {
  const migrate = jest.fn();
  const context = {
    strapi: {
      service: jest.fn(() => ({ migrateRelatedIdToDocumentId: migrate })),
    } as unknown as Core.Strapi,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (global as unknown as { strapi: Core.Strapi }).strapi = context.strapi;
  });

  it('backfills snapshots when Content Releases are already active', async () => {
    (navigationReleasesActive as jest.Mock).mockResolvedValue(true);

    await bootstrap(context);

    expect(backfillSnapshotsFromLive).toHaveBeenCalledWith(context);
  });

  it('does not backfill snapshots when Content Releases are inactive', async () => {
    (navigationReleasesActive as jest.Mock).mockResolvedValue(false);

    await bootstrap(context);

    expect(backfillSnapshotsFromLive).not.toHaveBeenCalled();
  });
});
