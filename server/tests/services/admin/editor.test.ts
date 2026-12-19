import { Core } from '@strapi/strapi';

import adminService from '../../../src/services/admin/admin';
import { selectNavigationEditor } from '../../../src/services/admin/editor';
import { liveNavigationEditor } from '../../../src/services/admin/live';
import { snapshotNavigationEditor } from '../../../src/services/admin/snapshot';
import { navigationReleasesActive } from '../../../src/services/releases';

jest.mock('../../../src/services/releases', () => ({
  ...jest.requireActual('../../../src/services/releases'),
  navigationReleasesActive: jest.fn(),
}));

jest.mock('../../../src/services/admin/live', () => ({
  liveNavigationEditor: jest.fn(),
}));

jest.mock('../../../src/services/admin/snapshot', () => ({
  snapshotNavigationEditor: jest.fn(),
}));

const context = { strapi: {} as Core.Strapi };

const liveEditor = {
  get: jest.fn(),
  getById: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  delete: jest.fn(),
  refreshNavigationLocale: jest.fn(),
  fillFromOtherLocale: jest.fn(),
};

const snapshotEditor = {
  get: jest.fn(),
  getById: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  delete: jest.fn(),
  refreshNavigationLocale: jest.fn(),
  fillFromOtherLocale: jest.fn(),
};

describe('navigation editor selection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (liveNavigationEditor as jest.Mock).mockReturnValue(liveEditor);
    (snapshotNavigationEditor as jest.Mock).mockReturnValue(snapshotEditor);
  });

  it('selects the live editor when Content Releases are inactive', async () => {
    (navigationReleasesActive as jest.Mock).mockResolvedValue(false);

    await expect(selectNavigationEditor(context)).resolves.toBe(liveEditor);
    expect(liveNavigationEditor).toHaveBeenCalledWith(context);
    expect(snapshotNavigationEditor).not.toHaveBeenCalled();
  });

  it('selects the snapshot editor when Content Releases are active', async () => {
    (navigationReleasesActive as jest.Mock).mockResolvedValue(true);

    await expect(selectNavigationEditor(context)).resolves.toBe(snapshotEditor);
    expect(snapshotNavigationEditor).toHaveBeenCalledWith(context);
    expect(liveNavigationEditor).not.toHaveBeenCalled();
  });
});

describe('admin facade editor dispatch', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (liveNavigationEditor as jest.Mock).mockReturnValue(liveEditor);
    (snapshotNavigationEditor as jest.Mock).mockReturnValue(snapshotEditor);
  });

  it('reads navigations through the selected editor', async () => {
    (navigationReleasesActive as jest.Mock).mockResolvedValue(true);
    snapshotEditor.get.mockResolvedValue([{ documentId: 'snap' }]);

    await expect(adminService(context).get({})).resolves.toEqual([{ documentId: 'snap' }]);
    expect(snapshotEditor.get).toHaveBeenCalledWith({});
    expect(liveEditor.get).not.toHaveBeenCalled();
  });

  it('updates a navigation through the selected editor', async () => {
    (navigationReleasesActive as jest.Mock).mockResolvedValue(false);
    const input = {
      auditLog: { emit: jest.fn() },
      payload: { id: 1, documentId: 'nav-1', items: [] },
    };
    liveEditor.put.mockResolvedValue({ documentId: 'nav-1' });

    await expect(adminService(context).put(input)).resolves.toEqual({ documentId: 'nav-1' });
    expect(liveEditor.put).toHaveBeenCalledWith(input);
    expect(snapshotEditor.put).not.toHaveBeenCalled();
  });
});
