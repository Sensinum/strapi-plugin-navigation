import type { Core } from '@strapi/types';
import middlewares from './middlewares';
import { registerSnapshotMiddleware } from './services/releases';

const register = ({ strapi }: { strapi: Core.Strapi }) => {
  strapi.server.use(middlewares.localeMiddleware({ strapi }));
  registerSnapshotMiddleware({ strapi });
};
export default register;
