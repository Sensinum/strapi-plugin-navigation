import type { Core } from '@strapi/strapi';

const ignoredProps = new Set(['asymmetricMatch']);

export const asProxy = <T extends any>(base: Partial<T>): T =>
  new Proxy(base as any, {
    get(target: any, property) {
      if (
        typeof property === 'string' &&
        target[property] === undefined &&
        !ignoredProps.has(property)
      ) {
        console.warn(`Property "${property}" unavailable at ${JSON.stringify(target)}`);
      }

      return target[property];
    },
  }) as T;

/**
 * A Strapi whose `db.transaction` records how a save moves through the database, so a test can
 * assert what ran inside the transaction, what ran after it, and what was rolled back.
 */
export const buildTransactionalStrapi = () => {
  const events: string[] = [];
  const logError = jest.fn();
  // The fake offers only the two members the services use, so it is narrowed once, here.
  const strapi = asProxy<Core.Strapi>({
    db: {
      transaction: async (callback: () => Promise<unknown>) => {
        events.push('begin');

        try {
          const result = await callback();

          events.push('commit');

          return result;
        } catch (error) {
          events.push('rollback');

          throw error;
        }
      },
    },
    log: { error: logError },
  } as unknown as Partial<Core.Strapi>);

  return { strapi, events, logError };
};
