import permissions from '../../src/permissions';

describe('permissions.render', () => {
  it('renders a navigation action from its permission tuple', () => {
    expect(permissions.navigation.read).toEqual(['navigation', 'read']);
    expect(permissions.render(permissions.navigation.read)).toBe('plugin::navigation.read');
    expect(permissions.render(permissions.navigation.update)).toBe('plugin::navigation.update');
    expect(permissions.render(permissions.navigation.settings)).toBe('plugin::navigation.settings');
  });

  it('renders a content-releases action from its permission tuple', () => {
    expect(permissions.contentReleases.createAction).toEqual(['content-releases', 'create-action']);
    expect(permissions.render(permissions.contentReleases.read)).toBe(
      'plugin::content-releases.read'
    );
    expect(permissions.render(permissions.contentReleases.create)).toBe(
      'plugin::content-releases.create'
    );
    expect(permissions.render(permissions.contentReleases.createAction)).toBe(
      'plugin::content-releases.create-action'
    );
  });
});
