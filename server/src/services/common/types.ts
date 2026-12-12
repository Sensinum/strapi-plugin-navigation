import { UID } from '@strapi/strapi';
import type { PathConflictItem } from '../../../../shared/navigationPathConflicts';
import { CreateBranchNavigationItemDTO, NavigationDTO, NavigationItemDTO } from '../../dtos';
import { NavigationDBSchema, NavigationItemDBSchema, NavigationItemsDBSchema } from '../../schemas';
import {
  ContentType,
  Effect,
  LifeCycleEvent,
  LifeCycleHookName,
  NavigationAction,
} from '../../types';

export type LifecycleHookRecord = Partial<Record<LifeCycleHookName, Array<Effect<LifeCycleEvent>>>>;

export interface RegisterLifeCycleHookInput {
  hookName: LifeCycleHookName;
  callback: Effect<LifeCycleEvent>;
  contentTypeName: ContentType;
}

export interface RunLifeCycleHookInput {
  contentTypeName: ContentType;
  event: LifeCycleEvent;
  hookName: LifeCycleHookName;
}

export interface MapToNavigationItemDTOInput {
  navigationItems: NavigationItemDBSchema[];
  populate: unknown;
  master?: Omit<NavigationDTO, 'items'>;
  parent?: NavigationItemDTO;
  locale?: string;
  status?: 'draft' | 'published';
}

export interface CreateBranchInput {
  navigationItems: CreateBranchNavigationItemDTO[];
  masterEntity: NavigationDBSchema | undefined;
  parentItem: NavigationItemDBSchema | undefined;
  action: NavigationAction;
  depth?: number;
  depthMax?: number;
}

export interface RemoveBranchInput {
  navigationItems?: NavigationItemsDBSchema;
  action?: NavigationAction;
  depth?: number;
  depthMax?: number;
}

export interface UpdateBranchInput {
  navigationItems: NavigationItemsDBSchema &
    {
      updated?: boolean;
    }[];
  masterEntity: NavigationDBSchema | undefined;
  parentItem: NavigationItemDBSchema | undefined;
  action: NavigationAction;
  depth?: number;
  depthMax?: number;
  /** Strict mode replaces the sibling check with the navigation-wide check run before any write. */
  strictMode?: boolean;
}

export interface AssertNoPathConflictsInput {
  navigationItems: PathConflictItem[];
  strictMode: boolean;
}

export interface AnalyzeBranchInput {
  navigationItems: (Omit<NavigationItemDBSchema, 'id' | 'documentId'> & {
    removed?: boolean;
    id?: number;
    documentId?: string;
  })[];
  masterEntity?: NavigationDBSchema;
  parentItem?: NavigationItemDBSchema;
  prevAction: NavigationAction;
  depth?: number;
  depthMax?: number;
  strictMode?: boolean;
}

export interface EmitEventInput<TEvent, TEntity> {
  uid: UID.Schema;
  event: TEvent;
  entity: TEntity;
}

export interface GetBranchNameInput {
  item: Omit<NavigationItemDBSchema, 'id' | 'documentId'> & {
    removed?: boolean;
    documentId?: string;
    id?: number;
  };
}

export interface BuildNestedStructureInput {
  navigationItems?: NavigationItemDBSchema[];
  id?: number;
}

export interface GetSlugInput {
  query: string;
}
