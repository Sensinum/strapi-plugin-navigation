import { faker } from '@faker-js/faker';
import { Core } from '@strapi/strapi';
import { Context as KoaContext } from 'koa';
import { omit } from 'lodash';

import buildAdminController, { KoaContextExtension } from '../../src/controllers/admin';
import { InvalidParamNavigationError } from '../../src/app-errors';
import { NavigationDTO, NavigationPluginConfigDTO } from '../../src/dtos';
import { NavigationItemDBSchema } from '../../src/schemas';
import { ConfigSchema } from '../../src/schemas/config';
import { AdminService, CommonService } from '../../src/services';
import { getPluginService } from '../../src/utils';
import { asProxy } from '../utils';

jest.mock('../../src/utils');

describe('Navigation', () => {
  describe('Server', () => {
    describe('Controller', () => {
      // Given
      const getMockNavigation = (extend: Partial<NavigationDTO> = {}): NavigationDTO => ({
        documentId: faker.string.uuid(),
        id: faker.number.int(),
        locale: 'en',
        name: faker.internet.domainWord(),
        slug: faker.internet.domainWord(),
        visible: faker.datatype.boolean(),
        items: [],
        ...extend,
      });
      const strapi = asProxy<Core.Strapi>({});

      describe('get()', () => {
        it('should read all navigations', async () => {
          // Given
          const navigations = Array.from({
            length: faker.number.int({ min: 2, max: 5 }),
          }).map(() => getMockNavigation());
          const get = jest.fn();
          const mockAdminService = asProxy<AdminService>({ get });

          get.mockReturnValue(navigations);

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.get();

          // Then
          expect(result).toEqual(navigations);
        });
      });

      describe('post()', () => {
        it('should create a navigation', () => {
          // Given
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            post: jest.fn(),
          });
          const mockNavigation = getMockNavigation();
          const body = {
            name: mockNavigation.name,
            visible: mockNavigation.visible,
          };

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          adminController.post(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: auditLogMock,
              request: asProxy<KoaContextExtension['request']>({
                body,
              }),
            })
          );

          // Then
          expect(mockAdminService.post).toHaveBeenCalledWith({
            payload: body,
            auditLog: auditLogMock,
          });
        });

        it('should handle an empty error', () => {
          // Given
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            post: jest.fn().mockRejectedValue(undefined),
          });
          const mockNavigation = getMockNavigation();
          const documentId = faker.string.uuid();
          const internalServerErrorMock = jest.fn();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          adminController.put(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: auditLogMock,
              params: { documentId },
              request: asProxy<KoaContextExtension['request']>({
                body: mockNavigation,
              }),
              internalServerError: internalServerErrorMock,
            })
          );

          // Then
          expect(internalServerErrorMock).toHaveBeenCalled();
        });

        it('should report original error details when service throws an Error', async () => {
          // Given
          const error = new Error('boom');
          const mockAdminService = asProxy<AdminService>({
            post: jest.fn().mockRejectedValue(error),
          });
          const internalServerErrorMock = jest.fn();
          const mockNavigation = getMockNavigation();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          await adminController.post(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: jest.fn(),
              request: asProxy<KoaContextExtension['request']>({
                body: { name: mockNavigation.name, visible: mockNavigation.visible },
              }),
              internalServerError: internalServerErrorMock,
            })
          );

          // Then
          expect(internalServerErrorMock).toHaveBeenCalledWith('Unable to create', {
            originalError: { name: error.name, message: error.message },
          });
        });

        it('should report empty original error when service throws a non-Error', async () => {
          // Given
          const mockAdminService = asProxy<AdminService>({
            post: jest.fn().mockRejectedValue('nope'),
          });
          const internalServerErrorMock = jest.fn();
          const mockNavigation = getMockNavigation();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          await adminController.post(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: jest.fn(),
              request: asProxy<KoaContextExtension['request']>({
                body: { name: mockNavigation.name, visible: mockNavigation.visible },
              }),
              internalServerError: internalServerErrorMock,
            })
          );

          // Then
          expect(internalServerErrorMock).toHaveBeenCalledWith('Unable to create', {
            originalError: {},
          });
        });

        it('should validate input', () => {
          // Given
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            post: jest.fn(),
          });
          const mockNavigation = getMockNavigation();
          const body = omit(
            {
              name: mockNavigation.name,
              visible: mockNavigation.visible,
            },
            faker.helpers.arrayElements(['name', 'visible'], { min: 1, max: 2 })
          );
          const internalServerErrorMock = jest.fn();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          adminController.post(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: auditLogMock,
              request: asProxy<KoaContextExtension['request']>({
                body,
              }),
              // TODO: error handling; fix this test case
              internalServerError: internalServerErrorMock,
            })
          );

          // Then
          expect(internalServerErrorMock).toHaveBeenCalled();
          expect(mockAdminService.post).not.toHaveBeenCalled();
        });
      });

      describe('put()', () => {
        it('should update navigation', () => {
          // Given
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            put: jest.fn(),
          });
          const mockNavigation = getMockNavigation();
          const documentId = faker.string.uuid();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          adminController.put(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: auditLogMock,
              params: { documentId },
              request: asProxy<KoaContextExtension['request']>({
                body: mockNavigation,
              }),
            })
          );

          // Then
          expect(mockAdminService.put).toHaveBeenCalledWith({
            payload: {
              ...mockNavigation,
              documentId,
            },
            auditLog: auditLogMock,
          });
        });

        it('should handle an empty error', async () => {
          // Given
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            put: jest.fn().mockRejectedValue(undefined),
          });
          const mockNavigation = getMockNavigation();
          const documentId = faker.string.uuid();
          const internalServerErrorMock = jest.fn();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          await adminController.put(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: auditLogMock,
              params: { documentId },
              request: asProxy<KoaContextExtension['request']>({
                body: mockNavigation,
              }),
              internalServerError: internalServerErrorMock,
            })
          );

          // Then
          expect(internalServerErrorMock).toHaveBeenCalled();
        });

        it('should report original error details when service throws an Error', async () => {
          // Given
          const error = new Error('boom');
          const mockAdminService = asProxy<AdminService>({
            put: jest.fn().mockRejectedValue(error),
          });
          const internalServerErrorMock = jest.fn();
          const badRequestMock = jest.fn();
          const documentId = faker.string.uuid();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          await adminController.put(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: jest.fn(),
              params: { documentId },
              request: asProxy<KoaContextExtension['request']>({
                body: getMockNavigation(),
              }),
              internalServerError: internalServerErrorMock,
              badRequest: badRequestMock,
            })
          );

          // Then
          expect(internalServerErrorMock).toHaveBeenCalledWith('Unable to update', {
            originalError: { name: error.name, message: error.message },
          });
          expect(badRequestMock).not.toHaveBeenCalled();
        });

        it('should validate input', () => {
          // Given
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            put: jest.fn(),
          });
          const mockNavigation = getMockNavigation();
          const body = omit(mockNavigation, ['id', 'name']);
          const documentId = faker.string.uuid();
          const badRequestMock = jest.fn();
          const internalServerErrorMock = jest.fn();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          adminController.put(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: auditLogMock,
              params: { documentId },
              request: asProxy<KoaContextExtension['request']>({
                body,
              }),
              badRequest: badRequestMock,
              internalServerError: internalServerErrorMock,
            })
          );

          // Then
          expect(badRequestMock).toHaveBeenCalled();
          expect(internalServerErrorMock).not.toHaveBeenCalled();
          expect(mockAdminService.put).not.toHaveBeenCalled();
        });

        it('should reject a non-object body', async () => {
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            put: jest.fn(),
          });
          const documentId = faker.string.uuid();
          const badRequestMock = jest.fn();
          const internalServerErrorMock = jest.fn();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          await adminController.put(
            asProxy<KoaContext & KoaContextExtension>({
              auditLog: auditLogMock,
              params: { documentId },
              request: asProxy<KoaContextExtension['request']>({
                body: null,
              }),
              badRequest: badRequestMock,
              internalServerError: internalServerErrorMock,
            })
          );

          expect(badRequestMock).toHaveBeenCalled();
          expect(internalServerErrorMock).not.toHaveBeenCalled();
          expect(mockAdminService.put).not.toHaveBeenCalled();
        });
      });

      describe('delete()', () => {
        it('should remove navigation', async () => {
          // Given
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            delete: jest.fn(),
          });
          const documentId = faker.string.uuid();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.delete(
            asProxy<KoaContext>({
              auditLog: auditLogMock,
              params: { documentId },
            })
          );

          // Then
          expect(mockAdminService.delete).toHaveBeenCalledWith({
            documentId,
            auditLog: auditLogMock,
          });
          expect(result).toEqual({});
        });

        it('should validate input', async () => {
          // Given
          const auditLogMock = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            delete: jest.fn(),
          });
          const id = faker.string.fromCharacters('fake-id-$', 30);

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // Then
          await expect(async () => {
            await adminController.delete(
              asProxy<KoaContext>({
                auditLog: auditLogMock,
                params: { id },
              })
            );
          }).rejects.toThrow();
          expect(mockAdminService.delete).not.toHaveBeenCalled();
        });
      });

      describe('config()', () => {
        it('should read config', async () => {
          // Given
          const mockConfig = asProxy<NavigationPluginConfigDTO>({
            allowedLevels: faker.number.int(),
            preferCustomContentTypes: faker.datatype.boolean(),
          });

          const mockAdminService = asProxy<AdminService>({
            config: jest.fn(),
          });

          (mockAdminService.config as jest.Mock).mockReturnValue(mockConfig);
          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.config();

          // Then
          expect(mockAdminService.config).toHaveBeenCalledWith({ viaSettingsPage: false });
          expect(result).toEqual(mockConfig);
        });
      });

      describe('settingsConfig()', () => {
        it('should read config', async () => {
          // Given
          const mockConfig = asProxy<NavigationPluginConfigDTO>({
            allowedLevels: faker.number.int(),
            preferCustomContentTypes: faker.datatype.boolean(),
          });

          const mockAdminService = asProxy<AdminService>({
            config: jest.fn(),
          });

          (mockAdminService.config as jest.Mock).mockReturnValue(mockConfig);
          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.settingsConfig();

          // Then
          expect(mockAdminService.config).toHaveBeenCalledWith({ viaSettingsPage: true });
          expect(result).toEqual(mockConfig);
        });
      });

      describe('updateConfig()', () => {
        it('should update config', async () => {
          // Given
          const nextConfig: ConfigSchema = {
            additionalFields: ['audience'],
            allowedLevels: faker.number.int(),
            cascadeMenuAttached: faker.datatype.boolean(),
            contentTypes: [],
            contentTypesNameFields: {
              default: [faker.string.alphanumeric({ length: 15 })],
            },
            contentTypesPopulate: {},
            gql: { navigationItemRelated: [] },
            isCacheEnabled: faker.datatype.boolean(),
            pathDefaultFields: {},
            preferCustomContentTypes: faker.datatype.boolean(),
            contentReleases: false,
          };
          const mockAdminService = asProxy<AdminService>({
            updateConfig: jest.fn(),
          });

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.updateConfig(
            asProxy<KoaContext & KoaContextExtension>({
              request: asProxy<KoaContextExtension['request']>({
                body: nextConfig,
              }),
            })
          );

          // Then
          expect(mockAdminService.updateConfig).toHaveBeenCalledWith({ config: nextConfig });
          expect(result).toEqual({});
        });

        it('should validate input', async () => {
          // Given
          const nextConfig = asProxy<ConfigSchema>({
            cascadeMenuAttached: faker.datatype.boolean(),
            contentTypes: [],
            contentTypesNameFields: {
              default: [faker.string.alphanumeric({ length: 15 })],
            },
            contentTypesPopulate: {},
            gql: { navigationItemRelated: [] },
            isCacheEnabled: faker.datatype.boolean(),
            pathDefaultFields: {},
            preferCustomContentTypes: faker.datatype.boolean(),
          });
          const mockAdminService = asProxy<AdminService>({
            updateConfig: jest.fn(),
          });

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // Then
          await expect(async () => {
            await adminController.updateConfig(
              asProxy<KoaContext & KoaContextExtension>({
                request: asProxy<KoaContextExtension['request']>({
                  body: nextConfig,
                }),
              })
            );
          }).rejects.toThrow();
          expect(mockAdminService.updateConfig).not.toHaveBeenCalled();
        });
      });

      describe('restoreConfig()', () => {
        it('should restore config', async () => {
          // Given
          const mockAdminService = asProxy<AdminService>({
            restoreConfig: jest.fn(),
          });

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.restoreConfig();

          // Then
          expect(mockAdminService.restoreConfig).toHaveBeenCalled();
          expect(result).toEqual({});
        });
      });

      describe('settingsRestart()', () => {
        it('should start system restart', async () => {
          // Given
          const mockAdminService = asProxy<AdminService>({
            restart: jest.fn(),
          });

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.settingsRestart();

          // Then
          expect(mockAdminService.restart).toHaveBeenCalled();
          expect(result).toEqual({});
        });
      });

      describe('getId()', () => {
        it('should read a navigation', async () => {
          // Given
          const getById = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            getById,
          });
          const documentId = faker.string.uuid();
          const navigationMock = getMockNavigation();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);
          getById.mockReturnValue(navigationMock);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.getById(
            asProxy<KoaContext>({
              params: { documentId },
            })
          );

          // Then
          expect(result).toEqual(result);
        });

        it('should validate input', async () => {
          // Given
          const getById = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            getById,
          });
          const documentId = faker.number.int();
          const navigationMock = getMockNavigation();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);
          getById.mockReturnValue(navigationMock);

          const adminController = buildAdminController({ strapi });

          // Then
          await expect(async () => {
            await adminController.getById(
              asProxy<KoaContext>({
                params: { documentId },
              })
            );
          }).rejects.toThrow();
        });
      });

      describe('getContentTypeItems()', () => {
        it('should return content types of a content type', async () => {
          // Given
          const items = [
            { documentId: faker.string.uuid() },
            { documentId: faker.string.uuid() },
            { documentId: faker.string.uuid() },
            { documentId: faker.string.uuid() },
          ];
          const getContentTypeItems = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            getContentTypeItems,
          });
          const model = faker.string.sample(10);

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);
          getContentTypeItems.mockReturnValue(items);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.getContentTypeItems(
            asProxy<KoaContext>({
              params: { model },
            })
          );

          // Then
          expect(result).toEqual(items);
        });

        it('should pass query and uid to the service', async () => {
          // Given
          const getContentTypeItems = jest.fn().mockResolvedValue([]);
          const mockAdminService = asProxy<AdminService>({
            getContentTypeItems,
          });
          const model = faker.string.sample(10);
          const query = { locale: 'en', page: '1' };

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          await adminController.getContentTypeItems(
            asProxy<KoaContext>({
              params: { model },
              query,
            })
          );

          // Then
          expect(getContentTypeItems).toHaveBeenCalledWith({ query, uid: model });
        });

        it('should default query to an empty object', async () => {
          // Given
          const getContentTypeItems = jest.fn().mockResolvedValue([]);
          const mockAdminService = asProxy<AdminService>({
            getContentTypeItems,
          });
          const model = faker.string.sample(10);

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          await adminController.getContentTypeItems(
            asProxy<KoaContext>({
              params: { model },
              query: undefined,
            })
          );

          // Then
          expect(getContentTypeItems).toHaveBeenCalledWith({ query: {}, uid: model });
        });

        it('should validate input', async () => {
          // Given
          const getContentTypeItems = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            getContentTypeItems,
          });
          const model = undefined;

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // Then
          await expect(async () => {
            await adminController.getContentTypeItems(
              asProxy<KoaContext>({
                params: { model },
              })
            );
          }).rejects.toThrow();
        });
      });

      describe('fillFromOtherLocale()', () => {
        it('should copy navigation details from navigation to navigation', async () => {
          // Given
          const navigation = getMockNavigation();
          const fillFromOtherLocale = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            fillFromOtherLocale,
          });
          const source = faker.string.uuid();
          const target = faker.string.uuid();
          const documentId = faker.string.uuid();
          const auditLog = jest.fn();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);
          fillFromOtherLocale.mockReturnValue(navigation);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.fillFromOtherLocale(
            asProxy<KoaContext>({
              params: { source, target, documentId },
              auditLog,
            })
          );

          // Then
          expect(result).toEqual(navigation);
          expect(mockAdminService.fillFromOtherLocale).toHaveBeenCalledWith({
            documentId,
            source,
            target,
            auditLog,
          });
        });

        it('should respond with bad request on InvalidParamNavigationError', async () => {
          // Given
          const error = new InvalidParamNavigationError('invalid param');
          const fillFromOtherLocale = jest.fn().mockRejectedValue(error);
          const mockAdminService = asProxy<AdminService>({
            fillFromOtherLocale,
          });
          const badRequestMock = jest.fn().mockReturnValue('bad-request');
          const params = {
            source: faker.string.uuid(),
            target: faker.string.uuid(),
            documentId: faker.string.uuid(),
          };

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.fillFromOtherLocale(
            asProxy<KoaContext>({
              params,
              auditLog: jest.fn(),
              badRequest: badRequestMock,
            })
          );

          // Then
          expect(badRequestMock).toHaveBeenCalledWith(error.message);
          expect(result).toEqual('bad-request');
        });

        it('should rethrow unknown errors', async () => {
          // Given
          const error = new Error('unexpected');
          const fillFromOtherLocale = jest.fn().mockRejectedValue(error);
          const mockAdminService = asProxy<AdminService>({
            fillFromOtherLocale,
          });
          const badRequestMock = jest.fn();
          const params = {
            source: faker.string.uuid(),
            target: faker.string.uuid(),
            documentId: faker.string.uuid(),
          };

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);

          const adminController = buildAdminController({ strapi });

          // Then
          await expect(
            adminController.fillFromOtherLocale(
              asProxy<KoaContext>({
                params,
                auditLog: jest.fn(),
                badRequest: badRequestMock,
              })
            )
          ).rejects.toBe(error);
          expect(badRequestMock).not.toHaveBeenCalled();
        });

        it.each([
          [faker.string.sample(), undefined, faker.string.sample()],
          [undefined, faker.string.sample(), faker.string.sample()],
          [faker.string.sample(), faker.string.sample(), undefined],
        ])('should validate input %s', async (documentId, source, target) => {
          // Given
          const navigationItem = getMockNavigation();
          const fillFromOtherLocale = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            fillFromOtherLocale,
          });
          const auditLog = jest.fn();

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);
          fillFromOtherLocale.mockReturnValue(navigationItem);

          const adminController = buildAdminController({ strapi });

          // Then
          await expect(async () => {
            await adminController.fillFromOtherLocale(
              asProxy<KoaContext>({
                params: { source, target, documentId },
                auditLog,
              })
            );
          }).rejects.toThrow();
        });
      });

      describe('readNavigationItemFromLocale()', () => {
        it('should copy navigation item from navigation to navigation', async () => {
          // Given
          const navigationItem = asProxy<NavigationItemDBSchema>({
            autoSync: faker.datatype.boolean(),
            path: faker.string.sample(10),
            title: faker.lorem.words(3),
          });
          const readNavigationItemFromLocale = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            readNavigationItemFromLocale,
          });
          const source = faker.string.uuid();
          const target = faker.string.uuid();
          const path = faker.string.sample(10);

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);
          readNavigationItemFromLocale.mockReturnValue(navigationItem);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.readNavigationItemFromLocale(
            asProxy<KoaContext>({
              params: { source, target },
              query: { path },
            })
          );

          // Then
          expect(result).toEqual(navigationItem);
        });

        it('should validate input', async () => {
          // Given
          const navigationItem = asProxy<NavigationItemDBSchema>({
            autoSync: faker.datatype.boolean(),
            path: faker.string.sample(10),
            title: faker.lorem.words(3),
          });
          const readNavigationItemFromLocale = jest.fn();
          const mockAdminService = asProxy<AdminService>({
            readNavigationItemFromLocale,
          });
          let [source, target] = faker.helpers.shuffle([faker.string.uuid(), undefined]);
          let path: unknown = faker.string.sample(10);

          (getPluginService as jest.Mock).mockReturnValue(mockAdminService);
          readNavigationItemFromLocale.mockReturnValue(navigationItem);

          const adminController = buildAdminController({ strapi });

          // Then
          await expect(async () => {
            await adminController.readNavigationItemFromLocale(
              asProxy<KoaContext>({
                params: { source, target },
                query: { path },
              })
            );
          }).rejects.toThrow();

          // Given
          source = faker.string.uuid();
          target = faker.string.uuid();
          path = faker.helpers.arrayElement([undefined, undefined, {}]);

          // Then
          await expect(async () => {
            await adminController.readNavigationItemFromLocale(
              asProxy<KoaContext>({
                params: { source, target },
                query: { path },
              })
            );
          }).rejects.toThrow();
        });
      });

      describe('getSlug()', () => {
        it('should map a string to a slug', async () => {
          // Given
          const slug = faker.string.sample(10);
          const getSlug = jest.fn();
          const mockCommonService = asProxy<CommonService>({
            getSlug,
          });
          const query = faker.string.sample(10);

          (getPluginService as jest.Mock).mockReturnValue(mockCommonService);
          getSlug.mockResolvedValue(slug);

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.getSlug(
            asProxy<KoaContext>({
              query: { q: query },
            })
          );

          // Then
          expect(result).toEqual({ slug });
        });

        it('should validate input', async () => {
          // Given
          const slug = faker.string.sample(10);
          const getSlug = jest.fn();
          const mockCommonService = asProxy<CommonService>({
            getSlug,
          });
          const query: unknown = faker.helpers.arrayElement([undefined, null, {}, []]);

          (getPluginService as jest.Mock).mockReturnValue(mockCommonService);
          getSlug.mockResolvedValue(slug);

          const adminController = buildAdminController({ strapi });

          // Then
          await expect(async () => {
            await adminController.getSlug(
              asProxy<KoaContext>({
                query: { q: query },
              })
            );
          }).rejects.toThrow();
        });
      });

      describe('release handlers', () => {
        const badRequest = jest.fn();

        beforeEach(() => {
          badRequest.mockReset();
        });

        it('publishes a snapshot locale', async () => {
          const publish = jest.fn().mockResolvedValue({ documentId: 'snap' });
          (getPluginService as jest.Mock).mockReturnValue(asProxy<AdminService>({ publish }));
          const adminController = buildAdminController({ strapi });

          await expect(
            adminController.publish(
              asProxy<KoaContext & KoaContextExtension>({
                params: { documentId: 'snap' },
                request: asProxy<KoaContextExtension['request']>({ body: { locale: 'en' } }),
              })
            )
          ).resolves.toEqual({ documentId: 'snap' });
          expect(publish).toHaveBeenCalledWith({ documentId: 'snap', locale: 'en' });
        });

        it('returns 400 when publish is refused', async () => {
          const publish = jest
            .fn()
            .mockRejectedValue(new InvalidParamNavigationError('Content Releases are not enabled'));
          (getPluginService as jest.Mock).mockReturnValue(asProxy<AdminService>({ publish }));
          const adminController = buildAdminController({ strapi });

          await adminController.publish(
            asProxy<KoaContext & KoaContextExtension>({
              params: { documentId: 'snap' },
              request: asProxy<KoaContextExtension['request']>({ body: { locale: 'en' } }),
              badRequest,
            })
          );

          expect(badRequest).toHaveBeenCalledWith('Content Releases are not enabled');
        });

        it('discards a snapshot locale and lists planned releases', async () => {
          const discard = jest.fn().mockResolvedValue({ documentId: 'snap' });
          const listReleases = jest.fn().mockResolvedValue([{ id: 1, name: 'Launch' }]);
          (getPluginService as jest.Mock).mockReturnValue(
            asProxy<AdminService>({ discard, listReleases })
          );
          const adminController = buildAdminController({ strapi });

          await expect(
            adminController.discard(
              asProxy<KoaContext & KoaContextExtension>({
                params: { documentId: 'snap' },
                request: asProxy<KoaContextExtension['request']>({ body: { locale: 'en' } }),
              })
            )
          ).resolves.toEqual({ documentId: 'snap' });
          await expect(adminController.listReleases()).resolves.toEqual([
            { id: 1, name: 'Launch' },
          ]);
        });

        it('creates a release and attaches a snapshot to an existing release', async () => {
          const createRelease = jest.fn().mockResolvedValue({ releaseId: 8 });
          const attachToRelease = jest.fn().mockResolvedValue({ releaseId: 4 });
          (getPluginService as jest.Mock).mockReturnValue(
            asProxy<AdminService>({ createRelease, attachToRelease })
          );
          const adminController = buildAdminController({ strapi });

          await expect(
            adminController.createRelease(
              asProxy<KoaContext & KoaContextExtension>({
                request: asProxy<KoaContextExtension['request']>({
                  body: { documentId: 'snap', locale: 'en', name: 'Launch' },
                }),
                state: { user: { id: 1 } },
              })
            )
          ).resolves.toEqual({ releaseId: 8 });
          await expect(
            adminController.addToRelease(
              asProxy<KoaContext & KoaContextExtension>({
                request: asProxy<KoaContextExtension['request']>({
                  body: { documentId: 'snap', locale: 'en', releaseId: 4 },
                }),
              })
            )
          ).resolves.toEqual({ releaseId: 4 });
        });

        it('rejects a publish request without a locale', async () => {
          (getPluginService as jest.Mock).mockReturnValue(
            asProxy<AdminService>({ publish: jest.fn() })
          );
          const adminController = buildAdminController({ strapi });

          await expect(
            adminController.publish(
              asProxy<KoaContext & KoaContextExtension>({
                params: { documentId: 'snap' },
                request: asProxy<KoaContextExtension['request']>({ body: {} }),
              })
            )
          ).rejects.toThrow();
        });
      });

      describe('settingsLocale()', () => {
        it('should return current locale settings', async () => {
          // Given
          const defaultLocale = faker.string.sample(10);
          const restLocale = [
            faker.string.sample(10),
            faker.string.sample(10),
            faker.string.sample(10),
          ];
          const readLocale = jest.fn();
          const mockCommonService = asProxy<CommonService>({
            readLocale,
          });

          (getPluginService as jest.Mock).mockReturnValue(mockCommonService);
          readLocale.mockResolvedValue({
            defaultLocale,
            restLocale,
          });

          const adminController = buildAdminController({ strapi });

          // When
          const result = await adminController.settingsLocale();

          // Then
          expect(result).toEqual({
            defaultLocale,
            restLocale,
          });
        });
      });
    });
  });
});
