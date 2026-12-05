import { Core } from '@strapi/strapi';

import adminService from '../../../src/services/admin/admin';
import commonService from '../../../src/services/common/common';
import { getPluginService } from '../../../src/utils';
import { asProxy } from '../../utils';

jest.mock('../../../src/repositories');
jest.mock('../../../src/utils');
jest.mock('../../../src/services/admin/utils', () => ({
  ...jest.requireActual('../../../src/services/admin/utils'),
  getCacheStatus: jest.fn().mockResolvedValue({ enabled: false, hasCachePlugin: false }),
}));
jest.mock('@strapi/utils', () => ({
  sanitize: { sanitizers: { defaultSanitizeOutput: jest.fn().mockResolvedValue({}) } },
}));
jest.mock('../../../src/config', () => ({
  configSetup: jest.fn().mockResolvedValue({ contentTypes: [] }),
}));

const storedConfig = (strictMode: boolean) => ({
  additionalFields: [],
  allowedLevels: 2,
  cascadeMenuAttached: true,
  contentTypes: [],
  contentTypesNameFields: {},
  contentTypesPopulate: {},
  defaultContentType: '',
  gql: { navigationItemRelated: [] },
  pathDefaultFields: {},
  preferCustomContentTypes: false,
  strictMode,
});

describe('adminService.config()', () => {
  const strapi = asProxy<Core.Strapi>({ plugin: jest.fn() } as any);

  it.each([true, false])(
    'returns strictMode %s as stored in the plugin config',
    async (strictMode) => {
      (global as any).strapi = {
        store: jest
          .fn()
          .mockReturnValue({ get: jest.fn().mockResolvedValue(storedConfig(strictMode)) }),
      };

      const common = commonService({ strapi });
      (getPluginService as jest.Mock).mockImplementation((_context, name: string) =>
        name === 'common' ? common : undefined
      );

      const service = adminService({ strapi });
      jest.spyOn(service, 'configContentTypes').mockResolvedValue([]);

      const result = await service.config({ viaSettingsPage: true });

      expect(result.strictMode).toBe(strictMode);
    }
  );
});
