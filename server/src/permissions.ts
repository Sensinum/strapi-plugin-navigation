'use strict';

import { Core } from '@strapi/strapi';

type ScopeActions = {
  navigation: 'read' | 'update' | 'settings';
  'content-releases': 'read' | 'create' | 'create-action';
};

export type PermissionAction<Scope extends keyof ScopeActions = keyof ScopeActions> = {
  [S in Scope]: readonly [S, ScopeActions[S]];
}[Scope];

const navigation = {
  read: ['navigation', 'read'],
  update: ['navigation', 'update'],
  settings: ['navigation', 'settings'],
} as const satisfies Record<string, PermissionAction<'navigation'>>;

const contentReleases = {
  read: ['content-releases', 'read'],
  create: ['content-releases', 'create'],
  createAction: ['content-releases', 'create-action'],
} as const satisfies Record<string, PermissionAction<'content-releases'>>;

const permissions = {
  render: ([scope, uid]: PermissionAction) => `plugin::${scope}.${uid}`,
  navigation,
  contentReleases,
};

export const setupPermissions = async ({ strapi }: { strapi: Core.Strapi }) => {
  // Add permissions
  const actions = [
    {
      section: 'plugins',
      displayName: 'Read',
      uid: permissions.navigation.read[1],
      pluginName: 'navigation',
    },
    {
      section: 'plugins',
      displayName: 'Update',
      uid: permissions.navigation.update[1],
      pluginName: 'navigation',
    },
    {
      section: 'plugins',
      displayName: 'Settings',
      uid: permissions.navigation.settings[1],
      pluginName: 'navigation',
    },
  ];
  await strapi.admin.services.permission.actionProvider.registerMany(actions);
};

export default permissions;
