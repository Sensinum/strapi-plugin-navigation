import { Core } from '@strapi/strapi';

import { renderNavigationChild } from '../../src/graphql/queries/render-navigation-child';
import { ClientService } from '../../src/services';
import { getPluginService } from '../../src/utils';
import { asProxy } from '../utils';

jest.mock('../../src/utils');

describe('Navigation', () => {
  describe('Server', () => {
    describe('GraphQL', () => {
      describe('renderNavigationChild', () => {
        const strapi = asProxy<Core.Strapi>({});
        const nexus = {
          nonNull: (x: unknown) => x,
          list: (x: unknown) => x,
          stringArg: () => 'String',
          booleanArg: () => 'Boolean',
        };

        it('should declare the childUiKey argument', () => {
          const config = renderNavigationChild({ strapi, nexus });

          expect(config.args).toHaveProperty('childUiKey');
        });

        it('should pass childUiKey through to renderChildren as childUIKey', async () => {
          // Given
          const renderChildren = jest.fn().mockResolvedValue([]);
          (getPluginService as jest.Mock).mockReturnValue(
            asProxy<ClientService>({ renderChildren })
          );

          const config = renderNavigationChild({ strapi, nexus });

          // When
          await config.resolve(undefined, {
            documentId: 'doc-1',
            childUiKey: 'child-key',
            type: 'TREE',
            menuOnly: true,
          });

          // Then
          expect(renderChildren).toHaveBeenCalledWith(
            expect.objectContaining({
              idOrSlug: 'doc-1',
              childUIKey: 'child-key',
              type: 'TREE',
              menuOnly: true,
              wrapRelated: true,
            })
          );
        });
      });
    });
  });
});
