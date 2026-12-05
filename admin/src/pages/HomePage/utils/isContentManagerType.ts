export const isContentManagerType = (uid?: string) =>
  Boolean(uid?.startsWith('api::') || uid?.startsWith('plugin::'));
