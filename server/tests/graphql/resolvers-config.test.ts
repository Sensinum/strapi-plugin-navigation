import {
  getResolversConfig,
  RENDER_CHILD_SCOPE,
  RENDER_SCOPE,
} from '../../src/graphql/resolvers-config';

describe('Navigation', () => {
  describe('Server', () => {
    describe('GraphQL resolvers config', () => {
      it('should use the REST render scopes', () => {
        expect(RENDER_SCOPE).toBe('plugin::navigation.client.render');
        expect(RENDER_CHILD_SCOPE).toBe('plugin::navigation.client.renderChild');
      });

      it('should require the render scope for renderNavigation', () => {
        expect(getResolversConfig()['Query.renderNavigation']).toEqual({
          auth: { scope: [RENDER_SCOPE] },
        });
      });

      it('should require the renderChild scope for renderNavigationChild', () => {
        expect(getResolversConfig()['Query.renderNavigationChild']).toEqual({
          auth: { scope: [RENDER_CHILD_SCOPE] },
        });
      });

      it('should not disable auth on either query', () => {
        const config = getResolversConfig();

        expect(config['Query.renderNavigation'].auth).not.toBe(false);
        expect(config['Query.renderNavigationChild'].auth).not.toBe(false);
      });
    });
  });
});
