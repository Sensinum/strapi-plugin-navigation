import { Core } from '@strapi/strapi';

import { NavigationView } from '../../schemas';
import { navigationReleasesActive } from '../releases';
import { liveNavigationEditor } from './live';
import { snapshotNavigationEditor } from './snapshot';
import {
  DeleteInput,
  FillFromOtherLocaleInput,
  GetByIdInput,
  GetInput,
  PostInput,
  PutInput,
} from './types';

export type NavigationEditor = {
  get(input: GetInput): Promise<NavigationView[]>;
  getById(input: GetByIdInput): Promise<NavigationView>;
  post(input: PostInput): Promise<NavigationView>;
  put(input: PutInput): Promise<NavigationView>;
  delete(input: DeleteInput): Promise<void>;
  refreshNavigationLocale(newLocale?: string): Promise<void>;
  fillFromOtherLocale(input: FillFromOtherLocaleInput): Promise<NavigationView>;
};

export const selectNavigationEditor = async (context: {
  strapi: Core.Strapi;
}): Promise<NavigationEditor> =>
  (await navigationReleasesActive(context))
    ? snapshotNavigationEditor(context)
    : liveNavigationEditor(context);
