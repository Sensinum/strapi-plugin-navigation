type BadRequestBody = { response?: { data?: { error?: { status?: unknown; message?: unknown } } } };

/**
 * The message a bad request (400) carried back from the server, or undefined when there is none.
 * The error arrives from the network, so its shape is checked rather than assumed. Other statuses
 * are left to the generic notification, because their messages are not meant for the editor.
 */
export const serverErrorMessage = (error: unknown): string | undefined => {
  const body = (error as BadRequestBody | undefined)?.response?.data?.error;

  if (body?.status !== 400) {
    return undefined;
  }

  return typeof body.message === 'string' && body.message.length > 0 ? body.message : undefined;
};
