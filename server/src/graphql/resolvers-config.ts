// GraphQL resolvers use the same permission scopes as the REST routes in
// `server/src/routes/client.ts` (`client.render` and `client.renderChild`).
// Strapi derives those scopes as `plugin::navigation.<handler>`.
export const RENDER_SCOPE = 'plugin::navigation.client.render';
export const RENDER_CHILD_SCOPE = 'plugin::navigation.client.renderChild';

export const getResolversConfig = () => ({
  'Query.renderNavigationChild': { auth: { scope: [RENDER_CHILD_SCOPE] } },
  'Query.renderNavigation': { auth: { scope: [RENDER_SCOPE] } },
});
