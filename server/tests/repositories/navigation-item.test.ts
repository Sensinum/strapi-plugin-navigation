import { Core } from '@strapi/strapi';
import { getNavigationItemRepository } from '../../src/repositories';
import { getPluginModels } from '../../src/utils';
import { asProxy } from '../utils';

jest.mock('../../src/utils', () => ({
  ...jest.requireActual('../../src/utils'),
  getPluginModels: jest.fn(),
}));

describe('navigationItemRepository.removeForIds()', () => {
  const log: string[] = [];
  const mockDelete = jest.fn();
  const strapi = asProxy<Core.Strapi>({
    documents: jest.fn().mockReturnValue({ delete: mockDelete }) as any,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    log.length = 0;

    (getPluginModels as jest.Mock).mockReturnValue({
      itemModel: { uid: 'plugin::navigation.navigation-item' },
    });
    mockDelete.mockImplementation(async ({ documentId }: { documentId: string }) => {
      log.push(`${documentId} start`);
      await Promise.resolve();
      log.push(`${documentId} end`);
    });
  });

  it('resolves only once every item is deleted, one after another', async () => {
    await getNavigationItemRepository({ strapi }).removeForIds(['a', 'b']);

    expect(log).toEqual(['a start', 'a end', 'b start', 'b end']);
  });

  it('rejects with the first failed delete and does not start the next one', async () => {
    const failure = new Error('hook rejected the delete');
    mockDelete.mockRejectedValueOnce(failure);

    await expect(getNavigationItemRepository({ strapi }).removeForIds(['a', 'b'])).rejects.toBe(
      failure
    );

    expect(mockDelete).toHaveBeenCalledTimes(1);
  });
});
