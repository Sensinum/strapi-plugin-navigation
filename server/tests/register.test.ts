import { Core } from '@strapi/types';

import register from '../src/register';
import { registerSnapshotMiddleware } from '../src/services/releases';

jest.mock('../src/middlewares', () => ({
  __esModule: true,
  default: {
    localeMiddleware: jest.fn(() => jest.fn()),
  },
}));

jest.mock('../src/services/releases', () => ({
  registerSnapshotMiddleware: jest.fn(),
}));

describe('register', () => {
  it('installs the snapshot publish middleware', () => {
    const strapi = {
      server: { use: jest.fn() },
    } as unknown as Core.Strapi;

    register({ strapi });

    expect(registerSnapshotMiddleware).toHaveBeenCalledWith({ strapi });
  });
});
