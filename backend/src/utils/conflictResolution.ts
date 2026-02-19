import { Task, ConflictResolution, ConflictNotification } from '../types';

/**
 * CONFLICT RESOLUTION STRATEGY
 * 
 * 1. DETERMINISTIC TIE-BREAKING:
 *    - Primary: Earlier timestamp wins
 *    - Secondary: If timestamps equal, lexicographically smaller userId wins
 *    - This ensures all clients reach the same conclusion
 * 
 * 2. PER-FIELD VERSIONING:
 *    - Each field (title, description, status, order) has its own version
 *    - Allows merging non-conflicting field updates
 * 
 * 3. CLEAR USER COMMUNICATION:
 *    - Losing user receives explicit conflict notification
 *    - Includes reason, server state, and what changed
 */

export interface ConflictResult {
  winner: 'local' | 'remote';
  mergedTask: Task;
  notification?: ConflictNotification;
}

/**
 * Deterministic tie-breaker for concurrent operations
 * Returns true if local wins, false if remote wins
 */
export function deterministicTieBreaker(
  localTimestamp: number,
  remoteTimestamp: number,
  localUserId: string,
  remoteUserId: string
): boolean {
  // Primary: Earlier timestamp wins
  if (localTimestamp !== remoteTimestamp) {
    return localTimestamp < remoteTimestamp;
  }
  
  // Secondary: Lexicographically smaller userId wins (deterministic)
  return localUserId < remoteUserId;
}

/**
 * Resolve concurrent move conflict
 * Move operations: Earlier timestamp wins (deterministic)
 */
export function resolveMoveConflict(
  task: Task,
  localMove: { status: string; order: string; timestamp: number; userId: string },
  remoteMove: { status: string; order: string; timestamp: number; userId: string }
): ConflictResult {
  const localWins = deterministicTieBreaker(
    localMove.timestamp,
    remoteMove.timestamp,
    localMove.userId,
    remoteMove.userId
  );
  
  if (localWins) {
    return {
      winner: 'local',
      mergedTask: {
        ...task,
        status: localMove.status as Task['status'],
        order: localMove.order,
        status_version: task.status_version + 1,
        order_version: task.order_version + 1,
        version: task.version + 1
      },
      notification: {
        type: 'conflict',
        operation: 'move',
        reason: 'Your move was applied (earlier timestamp)',
        serverState: {
          status: localMove.status,
          order: localMove.order
        }
      }
    };
  } else {
    return {
      winner: 'remote',
      mergedTask: {
        ...task,
        status: remoteMove.status as Task['status'],
        order: remoteMove.order,
        status_version: task.status_version + 1,
        order_version: task.order_version + 1,
        version: task.version + 1
      },
      notification: {
        type: 'conflict',
        operation: 'move',
        reason: `Another user's move was applied (earlier timestamp or priority)`,
        serverState: {
          status: remoteMove.status,
          order: remoteMove.order
        },
        yourChange: {
          status: localMove.status,
          order: localMove.order
        }
      }
    };
  }
}

/**
 * Resolve move + edit conflict
 * Strategy: Move takes precedence for position, edit preserved for content
 */
export function resolveMoveEditConflict(
  task: Task,
  move: { status: string; order: string; timestamp: number; userId: string; isLocal: boolean },
  edit: { title?: string; description?: string; timestamp: number; userId: string; isLocal: boolean }
): ConflictResult {
  // Move always wins for position
  const mergedTask: Task = {
    ...task,
    status: move.status as Task['status'],
    order: move.order,
    status_version: task.status_version + 1,
    order_version: task.order_version + 1,
    version: task.version + 1
  };
  
  // Edit is preserved for content
  if (edit.title !== undefined) {
    mergedTask.title = edit.title;
    mergedTask.title_version = task.title_version + 1;
  }
  if (edit.description !== undefined) {
    mergedTask.description = edit.description;
    mergedTask.description_version = task.description_version + 1;
  }
  
  const moveWon = move.isLocal;
  
  return {
    winner: moveWon ? 'local' : 'remote',
    mergedTask,
    notification: moveWon ? {
      type: 'conflict',
      operation: 'move-edit',
      reason: 'Your move was applied, other edit was also preserved',
      serverState: {
        status: move.status,
        order: move.order,
        title: mergedTask.title,
        description: mergedTask.description
      }
    } : {
      type: 'conflict',
      operation: 'move-edit',
      reason: 'Another user moved the task, but your edit was preserved',
      serverState: {
        status: move.status,
        order: move.order,
        title: mergedTask.title,
        description: mergedTask.description
      }
    }
  };
}

/**
 * Merge concurrent edits with per-field versioning
 * Non-conflicting fields are merged, conflicting fields use LWW
 */
export function mergeConcurrentEdits(
  baseTask: Task,
  localEdit: { title?: string; description?: string; timestamp: number; userId: string },
  remoteEdit: { title?: string; description?: string; timestamp: number; userId: string }
): ConflictResult {
  const merged = { ...baseTask };
  const conflicts: string[] = [];
  
  // Title conflict resolution
  if (localEdit.title !== undefined && remoteEdit.title !== undefined) {
    if (localEdit.title !== remoteEdit.title) {
      // Both changed title - use deterministic LWW
      const localWins = deterministicTieBreaker(
        localEdit.timestamp,
        remoteEdit.timestamp,
        localEdit.userId,
        remoteEdit.userId
      );
      merged.title = localWins ? localEdit.title : remoteEdit.title;
      if (!localWins) conflicts.push('title');
    } else {
      merged.title = localEdit.title;
    }
    merged.title_version++;
  } else if (localEdit.title !== undefined) {
    merged.title = localEdit.title;
    merged.title_version++;
  } else if (remoteEdit.title !== undefined) {
    merged.title = remoteEdit.title;
    merged.title_version++;
  }
  
  // Description conflict resolution
  if (localEdit.description !== undefined && remoteEdit.description !== undefined) {
    if (localEdit.description !== remoteEdit.description) {
      const localWins = deterministicTieBreaker(
        localEdit.timestamp,
        remoteEdit.timestamp,
        localEdit.userId,
        remoteEdit.userId
      );
      merged.description = localWins ? localEdit.description : remoteEdit.description;
      if (!localWins) conflicts.push('description');
    } else {
      merged.description = localEdit.description;
    }
    merged.description_version++;
  } else if (localEdit.description !== undefined) {
    merged.description = localEdit.description;
    merged.description_version++;
  } else if (remoteEdit.description !== undefined) {
    merged.description = remoteEdit.description;
    merged.description_version++;
  }
  
  merged.version++;
  
  const localWins = conflicts.length === 0;
  
  return {
    winner: localWins ? 'local' : 'remote',
    mergedTask: merged,
    notification: localWins ? undefined : {
      type: 'conflict',
      operation: 'edit',
      reason: `Another user's changes were applied to: ${conflicts.join(', ')}`,
      serverState: {
        title: merged.title,
        description: merged.description
      },
      conflictingFields: conflicts
    }
  };
}

/**
 * Resolve concurrent reorder within same column
 */
export function resolveReorderConflict(
  task: Task,
  localOrder: string,
  remoteOrder: string,
  localTimestamp: number,
  remoteTimestamp: number,
  localUserId: string,
  remoteUserId: string
): ConflictResult {
  const localWins = deterministicTieBreaker(
    localTimestamp,
    remoteTimestamp,
    localUserId,
    remoteUserId
  );
  
  const winningOrder = localWins ? localOrder : remoteOrder;
  
  return {
    winner: localWins ? 'local' : 'remote',
    mergedTask: {
      ...task,
      order: winningOrder,
      order_version: task.order_version + 1,
      version: task.version + 1
    },
    notification: localWins ? undefined : {
      type: 'conflict',
      operation: 'reorder',
      reason: 'Another user reordered this task (earlier timestamp)',
      serverState: { order: winningOrder }
    }
  };
}
