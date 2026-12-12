import { serverErrorMessage } from '../../src/pages/HomePage/utils/serverError';

describe('serverErrorMessage', () => {
  it('returns the message the server sent with a bad request', () => {
    const error = {
      response: { data: { error: { status: 400, message: 'Duplicate paths in navigation' } } },
    };

    expect(serverErrorMessage(error)).toBe('Duplicate paths in navigation');
  });

  it.each([400, 401, 403, 404, 499])(
    'returns the message the server sent with a %i response',
    (status) => {
      const error = { response: { data: { error: { status, message: 'Rejected by a hook' } } } };

      expect(serverErrorMessage(error)).toBe('Rejected by a hook');
    }
  );

  it('ignores a message that did not come with a client error', () => {
    expect(
      serverErrorMessage({ response: { data: { error: { status: 500, message: 'Boom' } } } })
    ).toBeUndefined();
    expect(
      serverErrorMessage({ response: { data: { error: { status: 399, message: 'Boom' } } } })
    ).toBeUndefined();
    expect(
      serverErrorMessage({ response: { data: { error: { status: '403', message: 'Boom' } } } })
    ).toBeUndefined();
    expect(
      serverErrorMessage({ response: { data: { error: { message: 'Boom' } } } })
    ).toBeUndefined();
  });

  it.each([
    ['null', null],
    ['a string', 'Network down'],
    ['a response that is not an object', { response: 'text' }],
    ['a response without data', { response: {} }],
    ['data that is null', { response: { data: null } }],
    ['an error body that is a string', { response: { data: { error: 'Boom' } } }],
  ])('returns undefined for %s', (_name, error) => {
    expect(serverErrorMessage(error)).toBeUndefined();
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
