export type TaskStatus = 'todo' | 'in-progress' | 'done';

export interface User {
  id: string;
  name: string;
  color: string;
  avatar?: string;
  cursor?: { x: number; y: number } | null;
  editingTaskId?: string | null;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  order: string;
  version: number;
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
  };
}

export interface UpdateTaskMessage extends BaseMessage {
  type: 'task:update';
  payload: {
    id: string;
    title?: string;
    description?: string;
    version: number;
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

export interface ConflictMessage extends BaseMessage {
  type: 'conflict';
  payload: {
    taskId: string;
    notification: ConflictNotification;
    serverVersion: Task;
  };
}

export type WebSocketMessage =
  | CreateTaskMessage
  | UpdateTaskMessage
  | MoveTaskMessage
  | DeleteTaskMessage
  | SyncResponseMessage
  | AckMessage
  | ConflictMessage
  | BaseMessage;

/**
 * Pending operation for offline queue
 * Preserves original timestamp for deterministic tie-breaking on replay
 */
export interface PendingOperation {
  id: string;
  message: WebSocketMessage;
  timestamp: number;        // When operation was queued
  retryCount: number;
  originalTimestamp: number; // Original client timestamp (for tie-breaking)
}

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected' | 'reconnecting';
