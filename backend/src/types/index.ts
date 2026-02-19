import { WebSocket } from 'ws';

export type TaskStatus = 'todo' | 'in-progress' | 'done';

export interface User {
  id: string;
  name: string;
  color: string;
  avatar?: string;
  cursor?: { x: number; y: number } | null;
  editingTaskId?: string | null;
}

/**
 * Task with per-field versioning for granular conflict detection
 */
export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  order: string;

  // Global version for optimistic concurrency
  version: number;

  // Per-field versions
  title_version: number;
  description_version: number;
  status_version: number;
  order_version: number;

  createdAt: string;
  updatedAt: string;
  lastModifiedBy: string;
  lastModifiedAt: string;
}

export type MessageType =
  | 'task:create'
  | 'task:update'
  | 'task:delete'
  | 'task:move'
  | 'task:reorder'
  | 'user:join'
  | 'user:leave'
  | 'user:cursor'
  | 'user:editing'
  | 'sync:request'
  | 'sync:response'
  | 'error'
  | 'ack'
  | 'conflict';

export interface BaseMessage {
  type: MessageType;
  id: string;
  timestamp: number;
  userId: string;
}

/**
 * Conflict notification sent to losing user
 * Provides clear communication about what happened
 */
export interface ConflictNotification {
  type: 'conflict';
  operation: 'move' | 'edit' | 'move-edit' | 'reorder' | 'delete';
  reason: string;
  serverState: Partial<Task>;
  yourChange?: Partial<Task>;
  conflictingFields?: string[];
}

export interface CreateTaskMessage extends BaseMessage {
  type: 'task:create';
  payload: {
    title: string;
    description: string;
    status: TaskStatus;
    order: string;
    task?: Task;
  };
}

export interface UpdateTaskMessage extends BaseMessage {
  type: 'task:update';
  payload: {
    id: string;
    title?: string;
    description?: string;
    version: number;
    titleVersion?: number;
    descriptionVersion?: number;
    task?: Task;
  };
}

export interface MoveTaskMessage extends BaseMessage {
  type: 'task:move';
  payload: {
    id: string;
    fromStatus: TaskStatus;
    toStatus: TaskStatus;
    newOrder: string;
    version: number;
    task?: Task;
  };
}

export interface DeleteTaskMessage extends BaseMessage {
  type: 'task:delete';
  payload: {
    id: string;
    version: number;
  };
}

export interface SyncResponseMessage extends BaseMessage {
  type: 'sync:response';
  payload: {
    tasks: Task[];
    users: User[];
  };
}

/**
 * Acknowledgment with conflict information
 */
export interface AckMessage extends BaseMessage {
  type: 'ack';
  payload: {
    originalMessageId: string;
    task?: Task;
    conflict: boolean;
    conflictNotification?: ConflictNotification;
    serverVersion?: Task;
  };
}

/**
 * Explicit conflict message for losing user
 */
export interface ConflictMessage extends BaseMessage {
  type: 'conflict';
  payload: {
    taskId: string;
    notification: ConflictNotification;
    serverVersion: Task;
  };
}

export interface ErrorMessage extends BaseMessage {
  type: 'error';
  payload: {
    code: string;
    message: string;
    originalMessageId?: string;
  };
}

export interface SyncRequestMessage extends BaseMessage {
  type: 'sync:request';
  payload?: any;
}

export interface UserJoinMessage extends BaseMessage {
  type: 'user:join';
  payload: {
    user: User;
  };
}

export interface UserLeaveMessage extends BaseMessage {
  type: 'user:leave';
  payload: {
    userId: string;
  };
}

export interface UserCursorMessage extends BaseMessage {
  type: 'user:cursor';
  payload: {
    userId: string;
    cursor: { x: number; y: number } | null;
  };
}

export interface UserEditingMessage extends BaseMessage {
  type: 'user:editing';
  payload: {
    userId: string;
    taskId: string | null;
  };
}

export type WebSocketMessage =
  | CreateTaskMessage
  | UpdateTaskMessage
  | MoveTaskMessage
  | DeleteTaskMessage
  | SyncRequestMessage
  | SyncResponseMessage
  | AckMessage
  | ConflictMessage
  | UserJoinMessage
  | UserLeaveMessage
  | UserCursorMessage
  | UserEditingMessage
  | ErrorMessage
  | BaseMessage;

export interface ClientConnection {
  id: string; // Connection ID (socket ID)
  ws: WebSocket;
  userId: string;
  user: User;
  isAlive: boolean;
  lastPing: number;
}

export interface ConflictResolution {
  winner: 'local' | 'remote';
  mergedTask?: Task;
  serverVersion: Task;
  reason: string;
}

/**
 * Pending operation for offline queue
 */
export interface PendingOperation {
  id: string;
  message: WebSocketMessage;
  timestamp: number;
  retryCount: number;
  originalTimestamp: number; // For deterministic tie-breaking on replay
}
