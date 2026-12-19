'use strict';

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

export default {
  render: ([scope, uid]: PermissionAction) => `plugin::${scope}.${uid}`,
  navigation,
  contentReleases,
};
