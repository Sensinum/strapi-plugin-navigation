import packageJson from '../../package.json';

describe('plugin package', () => {
  // The controller tells a hook's Strapi error apart with `instanceof errors.ApplicationError`. That
  // only matches when the plugin and the host app share one `@strapi/utils`. A package that is not a
  // peer dependency gets bundled into the build, so the plugin would check against its own copy.
  it('shares @strapi/utils with the host app, so a hook error is recognised', () => {
    expect(packageJson.peerDependencies).toHaveProperty('@strapi/utils');
  });
});
