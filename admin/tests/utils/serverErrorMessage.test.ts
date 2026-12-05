import { serverErrorMessage } from '../../src/pages/HomePage/utils/serverError';

describe('serverErrorMessage', () => {
  it('returns the message the server sent with a bad request', () => {
    const error = {
      response: { data: { error: { status: 400, message: 'Duplicate paths in navigation' } } },
    };

    expect(serverErrorMessage(error)).toBe('Duplicate paths in navigation');
  });

  it('ignores a message that did not come with a bad request', () => {
    expect(
      serverErrorMessage({ response: { data: { error: { status: 500, message: 'Boom' } } } })
    ).toBeUndefined();
    expect(
      serverErrorMessage({ response: { data: { error: { message: 'Boom' } } } })
    ).toBeUndefined();
  });

  it('returns undefined when the error has no server message', () => {
    expect(serverErrorMessage(new Error('Network down'))).toBeUndefined();
    expect(serverErrorMessage(undefined)).toBeUndefined();
    expect(
      serverErrorMessage({ response: { data: { error: { status: 400, message: '' } } } })
    ).toBeUndefined();
    expect(
      serverErrorMessage({ response: { data: { error: { status: 400, message: 42 } } } })
    ).toBeUndefined();
  });
});
