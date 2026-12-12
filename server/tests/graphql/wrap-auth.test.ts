import path from 'path';

import { errors } from '@strapi/utils';
import { graphql, GraphQLNonNull, GraphQLObjectType, GraphQLSchema, GraphQLString } from 'graphql';

import {
  getResolversConfig,
  RENDER_CHILD_SCOPE,
  RENDER_SCOPE,
} from '../../src/graphql/resolvers-config';

// `wrapResolvers` is the function @strapi/plugin-graphql uses to enforce `resolversConfig.auth`.
// It is not part of the plugin's public exports, so load it from its dist folder.
const pluginGraphqlServerDir = path.dirname(
  require.resolve('@strapi/plugin-graphql/strapi-server')
);
const { wrapResolvers } = require(
  path.join(pluginGraphqlServerDir, 'services/content-api/wrap-resolvers.js')
);

type Token = { scopes: string[] } | null;

// Mirrors the real verify semantics: no token -> unauthorized; token without the required scope -> rejected.
const verify = jest.fn(
  async (auth: { token: Token } | undefined, config: { scope?: string[] } = {}) => {
    const token = auth?.token;
    if (!token) {
      throw new errors.UnauthorizedError();
    }
    const required = config.scope ?? [];
    if (!required.every((s) => token.scopes.includes(s))) {
      throw new errors.ForbiddenError();
    }
  }
);

const buildSchema = (resolvers: Record<string, jest.Mock>) =>
  new GraphQLSchema({
    query: new GraphQLObjectType({
      name: 'Query',
      fields: {
        renderNavigation: {
          type: GraphQLString,
          args: { navigationIdOrSlug: { type: new GraphQLNonNull(GraphQLString) } },
          resolve: resolvers.renderNavigation,
        },
        renderNavigationChild: {
          type: GraphQLString,
          args: {
            documentId: { type: new GraphQLNonNull(GraphQLString) },
            childUiKey: { type: new GraphQLNonNull(GraphQLString) },
          },
          resolve: resolvers.renderNavigationChild,
        },
      },
    }),
  });

const strapi: any = {
  auth: { verify },
  get: () => ({ resolve: () => [] }),
  middleware: () => undefined,
};

const run = (schema: GraphQLSchema, source: string, token: Token) =>
  graphql({ schema, source, contextValue: { state: { auth: { token } } } });

describe('Navigation', () => {
  describe('Server', () => {
    describe('GraphQL auth wrapper', () => {
      const navigationQuery = '{ renderNavigation(navigationIdOrSlug: "main") }';
      const childQuery = '{ renderNavigationChild(documentId: "d", childUiKey: "k") }';

      let resolvers: Record<string, jest.Mock>;
      let schema: GraphQLSchema;

      beforeEach(() => {
        verify.mockClear();
        resolvers = {
          renderNavigation: jest.fn().mockReturnValue('nav'),
          renderNavigationChild: jest.fn().mockReturnValue('child'),
        };
        schema = buildSchema(resolvers);
        wrapResolvers({
          schema,
          strapi,
          extension: { resolversConfig: getResolversConfig() },
        });
      });

      describe('renderNavigation', () => {
        it('should reject requests without a token', async () => {
          const result = await run(schema, navigationQuery, null);

          expect(result.errors?.[0]?.message).toBe('Forbidden access');
          expect(resolvers.renderNavigation).not.toHaveBeenCalled();
        });

        it('should reject tokens without the render scope', async () => {
          const result = await run(schema, navigationQuery, {
            scopes: ['plugin::navigation.client.renderChild'],
          });

          expect(result.errors?.[0]?.message).toBe('Forbidden access');
          expect(resolvers.renderNavigation).not.toHaveBeenCalled();
        });

        it('should allow tokens with the render scope', async () => {
          const result = await run(schema, navigationQuery, { scopes: [RENDER_SCOPE] });

          expect(result.errors).toBeUndefined();
          expect(result.data).toEqual({ renderNavigation: 'nav' });
          expect(resolvers.renderNavigation).toHaveBeenCalledTimes(1);
        });
      });

      describe('renderNavigationChild', () => {
        it('should reject requests without a token', async () => {
          const result = await run(schema, childQuery, null);

          expect(result.errors?.[0]?.message).toBe('Forbidden access');
          expect(resolvers.renderNavigationChild).not.toHaveBeenCalled();
        });

        it('should reject tokens without the renderChild scope', async () => {
          const result = await run(schema, childQuery, { scopes: [RENDER_SCOPE] });

          expect(result.errors?.[0]?.message).toBe('Forbidden access');
          expect(resolvers.renderNavigationChild).not.toHaveBeenCalled();
        });

        it('should allow tokens with the renderChild scope', async () => {
          const result = await run(schema, childQuery, { scopes: [RENDER_CHILD_SCOPE] });

          expect(result.errors).toBeUndefined();
          expect(result.data).toEqual({ renderNavigationChild: 'child' });
          expect(resolvers.renderNavigationChild).toHaveBeenCalledTimes(1);
        });
      });
    });
  });
});
