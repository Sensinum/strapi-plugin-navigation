import { createContext } from 'react';

import { noConflictingViewIds } from '../../utils/path';

/**
 * The `viewId`s of the items that take part in a strict mode path conflict.
 * Provided once for the whole tree, so each item reads its own mark without prop drilling.
 */
export const PathConflictsContext = createContext<ReadonlySet<number>>(noConflictingViewIds);
