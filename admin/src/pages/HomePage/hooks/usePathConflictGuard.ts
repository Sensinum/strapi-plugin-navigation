import { useNotification } from '@strapi/strapi/admin';
import { useCallback } from 'react';
import { useIntl } from 'react-intl';

import { PathConflictItem } from '../../../../../shared/navigationPathConflicts';
import { getTrad } from '../../../translations';
import { conflictingPaths, describePathConflicts } from '../utils/path';
import { useConfig } from './useAPI';

/**
 * Guards a save against strict mode path conflicts. `blocksSave` tells the editor why and
 * answers true when the save must not go on.
 *
 * Until the config has loaded the flag reads as off. That is safe: the server checks the
 * same rule on save, so the worst case is one rejected save, never a bad write.
 */
export const usePathConflictGuard = () => {
  const { formatMessage } = useIntl();
  const { toggleNotification } = useNotification();
  const configQuery = useConfig();

  const strictMode = configQuery.data?.strictMode ?? false;

  const blocksSave = useCallback(
    (items: PathConflictItem[]): boolean => {
      const conflicts = conflictingPaths(items, strictMode);

      if (conflicts.length === 0) {
        return false;
      }

      toggleNotification({
        type: 'warning',
        message: formatMessage(getTrad('notification.navigation.pathConflicts'), {
          paths: describePathConflicts(conflicts),
        }),
      });

      return true;
    },
    [strictMode, toggleNotification, formatMessage]
  );

  return { strictMode, blocksSave };
};
