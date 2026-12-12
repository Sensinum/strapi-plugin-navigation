import { Core } from '@strapi/strapi';
import { errors } from '@strapi/utils';
import { Context as KoaContext } from 'koa';
import * as z from 'zod';
import { InvalidParamNavigationError } from '../app-errors';
import { DynamicSchemas } from '../schemas';
import { getPluginService } from '../utils';
import { fillFromOtherLocaleParams, idSchema } from './validators';

export type KoaContextExtension = {
  request: KoaContext['request'] & {
    body: unknown;
  };
};

/**
 * Strapi's own errors, thrown by a lifecycle hook of the host app. The shape is checked as well as
 * the class, because an app can hold another copy of `@strapi/utils` than the plugin does, and an
 * error from that copy fails `instanceof`. Every `ApplicationError` has a `details` object.
 */
const hasDetailsObject = (value: object): boolean =>
  'details' in value && typeof value.details === 'object' && value.details !== null;

const isStrapiApplicationError = (error: unknown): error is Error =>
  error instanceof errors.ApplicationError || (error instanceof Error && hasDetailsObject(error));

/**
 * Answers a failed create or update. Invalid input is the editor's to fix, so it is a 400 with its
 * message. A lifecycle hook cancels a save by throwing a Strapi error, and Strapi's error
 * middleware owns its status and body, so it is passed on instead of being flattened into a 500.
 */
const respondToSaveError = (ctx: KoaContext, error: unknown, failureMessage: string) => {
  if (error instanceof z.ZodError || error instanceof InvalidParamNavigationError) {
    return ctx.badRequest(error.message);
  }

  if (isStrapiApplicationError(error)) {
    throw error;
  }

  const originalError =
    error instanceof Error
      ? {
          name: error.name,
          message: error.message,
        }
      : {};

  return ctx.internalServerError(failureMessage, { originalError });
};

export default function adminController(context: { strapi: Core.Strapi }) {
  return {
    getAdminService() {
      return getPluginService(context, 'admin');
    },

    getCommonService() {
      return getPluginService(context, 'common');
    },

    async get() {
      return await this.getAdminService().get({});
    },

    async post(ctx: KoaContext & KoaContextExtension) {
      const { auditLog } = ctx;

      try {
        return await this.getAdminService().post({
          payload: DynamicSchemas.createNavigationSchema.parse(ctx.request.body),
          auditLog,
        });
      } catch (error) {
        return respondToSaveError(ctx, error, 'Unable to create');
      }
    },

    async put(ctx: KoaContext & KoaContextExtension) {
      const {
        params: { documentId },
        auditLog,
      } = ctx;

      try {
        const body = z.record(z.string(), z.unknown()).parse(ctx.request.body);

        return await this.getAdminService().put({
          auditLog,
          payload: DynamicSchemas.updateNavigationSchema.parse({
            ...body,
            documentId,
          }),
        });
      } catch (error) {
        return respondToSaveError(ctx, error, 'Unable to update');
      }
    },

    async delete(ctx: KoaContext) {
      const {
        auditLog,
        params: { documentId },
      } = ctx;

      await this.getAdminService().delete({
        documentId: idSchema.parse(documentId),
        auditLog,
      });

      return {};
    },

    config() {
      return this.getAdminService().config({ viaSettingsPage: false });
    },

    async updateConfig(ctx: KoaContext & KoaContextExtension) {
      await this.getAdminService().updateConfig({
        config: DynamicSchemas.configSchema.parse(ctx.request.body),
      });

      return {};
    },

    async restoreConfig() {
      await this.getAdminService().restoreConfig();

      return {};
    },

    settingsConfig() {
      return this.getAdminService().config({ viaSettingsPage: true });
    },

    async settingsRestart() {
      await this.getAdminService().restart();

      return {};
    },

    getById(ctx: KoaContext) {
      const {
        params: { documentId },
      } = ctx;

      return this.getAdminService().getById({ documentId: idSchema.parse(documentId) });
    },

    getContentTypeItems(ctx: KoaContext) {
      const {
        params: { model },
        query = {},
      } = ctx;

      return this.getAdminService().getContentTypeItems({
        query: z.record(z.string(), z.unknown()).parse(query),
        uid: z.string().parse(model),
      });
    },

    async fillFromOtherLocale(ctx: KoaContext) {
      const { params, auditLog } = ctx;
      const { source, target, documentId } = fillFromOtherLocaleParams.parse(params);

      try {
        return await this.getAdminService().fillFromOtherLocale({
          source,
          target,
          documentId,
          auditLog,
        });
      } catch (error) {
        if (error instanceof InvalidParamNavigationError) {
          return ctx.badRequest(error.message);
        }

        throw error;
      }
    },

    readNavigationItemFromLocale(ctx: KoaContext) {
      const {
        params: { source, target },
        query: { path },
      } = ctx;

      return this.getAdminService().readNavigationItemFromLocale({
        path: z.string().parse(path),
        source: idSchema.parse(source),
        target: idSchema.parse(target),
      });
    },

    getSlug(ctx: KoaContext) {
      const {
        query: { q },
      } = ctx;

      return this.getCommonService()
        .getSlug({ query: z.string().parse(q) })
        .then((slug) => ({ slug }));
    },

    settingsLocale() {
      return this.getCommonService().readLocale();
    },
  };
}
