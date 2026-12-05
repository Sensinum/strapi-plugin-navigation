import { z } from 'zod';

const clientErrorStatusMin = 400;
const clientErrorStatusMax = 499;

/** The part of a failed request that carries a client error (4xx) written for the editor. */
const clientErrorSchema = z.object({
  response: z.object({
    data: z.object({
      error: z.object({
        status: z.number().min(clientErrorStatusMin).max(clientErrorStatusMax),
        message: z.string().min(1),
      }),
    }),
  }),
});

/**
 * The message a client error (4xx) carried back from the server, or undefined when there is none.
 * A lifecycle hook can reject a save with any Strapi error, such as a 400 validation or a 403
 * policy error, and its message is written for the editor. The error arrives from the network, so
 * its shape is checked rather than assumed. A 5xx message is not meant for the editor, so it is
 * left to the generic notification.
 */
export const serverErrorMessage = (error: unknown): string | undefined => {
  const parsed = clientErrorSchema.safeParse(error);

  return parsed.success ? parsed.data.response.data.error.message : undefined;
};
