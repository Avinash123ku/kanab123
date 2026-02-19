import { WebSocket } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import {
  WebSocketMessage,
  CreateTaskMessage,
  UpdateTaskMessage,
  MoveTaskMessage,
  DeleteTaskMessage,
  SyncRequestMessage,
  AckMessage,
  ErrorMessage,
  ConflictMessage,
  ClientConnection,
  User,
  ConflictNotification,
} from '../types';
import {
  createTask,
  updateTask,
  moveTask,
  deleteTask,
  getAllTasks,
  getTaskById,
} from '../db/tasks';
import {
  resolveMoveConflict,
  mergeConcurrentEdits,
  deterministicTieBreaker,
} from '../utils/conflictResolution';

const clients = new Map<string, ClientConnection>(); // Key: connectionId

export function getClients(): Map<string, ClientConnection> {
  return clients;
}

export function addClient(connection: ClientConnection): void {
  // Check if this user is already connected via another socket
  const isUserOnline = Array.from(clients.values()).some(
    c => c.userId === connection.userId
  );

  clients.set(connection.id, connection);

  // Only broadcast join if this is the first connection for this user
  if (!isUserOnline) {
    broadcast({
      type: 'user:join',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: connection.userId,
      payload: { user: connection.user }
    }, connection.id);
  } else {
    // If user is already online, we might want to send them the current state immediately?
    // The client will request sync anyway.
  }
}

export function removeClient(connectionId: string): void {
  const client = clients.get(connectionId);
  if (!client) return;

  const userId = client.userId;
  clients.delete(connectionId);

  // Check if user has any other active connections
  const hasRemainingConnections = Array.from(clients.values()).some(
    c => c.userId === userId
  );

  // Only broadcast leave if this was the last connection
  if (!hasRemainingConnections) {
    broadcast({
      type: 'user:leave',
      id: uuidv4(),
      timestamp: Date.now(),
      userId,
      payload: { userId }
    });
  }
}

export function broadcast(message: WebSocketMessage, excludeConnectionId?: string): void {
  const messageStr = JSON.stringify(message);
  clients.forEach((client) => {
    if (client.id !== excludeConnectionId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(messageStr);
    }
  });
}

export function sendToUser(userId: string, message: WebSocketMessage): void {
  // Send to all connections for this user
  const messageStr = JSON.stringify(message);
  clients.forEach((client) => {
    if (client.userId === userId && client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(messageStr);
    }
  });
}

export async function handleMessage(
  message: WebSocketMessage,
  client: ClientConnection
): Promise<void> {
  const logFile = 'delete_debug_log.txt';
  try {
    if (message.type === 'task:delete') {
      logToFile(logFile, 'Router: Received task:delete message', message);
    }
    switch (message.type) {
      case 'task:create':
        await handleCreateTask(message as CreateTaskMessage, client);
        break;
      case 'task:update':
        await handleUpdateTask(message as UpdateTaskMessage, client);
        break;
      case 'task:move':
        await handleMoveTask(message as MoveTaskMessage, client);
        break;
      case 'task:delete':
        await handleDeleteTask(message as DeleteTaskMessage, client);
        break;
      case 'sync:request':
        await handleSyncRequest(message as SyncRequestMessage, client);
        break;
      default:
        sendError(client.userId, 'UNKNOWN_MESSAGE_TYPE', 'Unknown message type', message.id);
    }
  } catch (error) {
    console.error('Error handling message:', error);
    sendError(client.userId, 'INTERNAL_ERROR', 'Failed to process message', message.id);
  }
}

async function handleCreateTask(message: CreateTaskMessage, client: ClientConnection): Promise<void> {
  try {
    const { title, description, status, order } = message.payload;
    const task = await createTask(title, description, status, order, client.userId);

    // Send acknowledgment
    const ack: AckMessage = {
      type: 'ack',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: client.userId,
      payload: { originalMessageId: message.id, task, conflict: false }
    };
    sendToUser(client.userId, ack);

    // Broadcast to others (excluding THIS connection, but including user's other connections)
    broadcast({
      ...message,
      payload: { ...message.payload, task }
    }, client.id);
  } catch (error) {
    console.error('Error creating task:', error);
    sendError(client.userId, 'CREATE_FAILED', 'Failed to create task', message.id);
  }
}

async function handleUpdateTask(message: UpdateTaskMessage, client: ClientConnection): Promise<void> {
  try {
    const { id, title, description, version } = message.payload;

    // Get current task state
    const currentTask = await getTaskById(id);
    if (!currentTask) {
      sendError(client.userId, 'TASK_NOT_FOUND', 'Task not found', message.id);
      return;
    }

    // Check for version conflict
    if (currentTask.version !== version) {
      // Conflict detected - merge with per-field versioning
      const localEdit = {
        title,
        description,
        timestamp: message.timestamp,
        userId: client.userId
      };

      // Get the edit that caused the version mismatch (from another user)
      // In practice, we'd look this up from operations_log
      const remoteEdit = {
        title: currentTask.title !== title ? currentTask.title : undefined,
        description: currentTask.description !== description ? currentTask.description : undefined,
        timestamp: Date.now() - 100, // Simulated earlier edit
        userId: currentTask.lastModifiedBy
      };

      const result = mergeConcurrentEdits(currentTask, localEdit, remoteEdit);

      // Apply merged result
      await updateTask(id, {
        title: result.mergedTask.title,
        description: result.mergedTask.description
      }, currentTask.version, client.userId);

      // Send acknowledgment with conflict info
      const ack: AckMessage = {
        type: 'ack',
        id: uuidv4(),
        timestamp: Date.now(),
        userId: client.userId,
        payload: {
          originalMessageId: message.id,
          task: result.mergedTask,
          conflict: true,
          conflictNotification: result.notification,
          serverVersion: result.mergedTask
        }
      };
      sendToUser(client.userId, ack);

      // Broadcast merged task to all clients
      broadcast({
        type: 'task:update',
        id: uuidv4(),
        timestamp: Date.now(),
        userId: client.userId,
        payload: {
          id,
          task: result.mergedTask,
          version: result.mergedTask.version
        }
      }, client.id); // Exclude sender

      return;
    }

    // No conflict - normal update
    const result = await updateTask(id, { title, description }, version, client.userId);

    const ack: AckMessage = {
      type: 'ack',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: client.userId,
      payload: { originalMessageId: message.id, task: result.task, conflict: false }
    };
    sendToUser(client.userId, ack);

    broadcast({
      ...message,
      payload: { ...message.payload, task: result.task }
    }, client.id); // Exclude sender
  } catch (error) {
    console.error('Error updating task:', error);
    sendError(client.userId, 'UPDATE_FAILED', 'Failed to update task', message.id);
  }
}

async function handleMoveTask(message: MoveTaskMessage, client: ClientConnection): Promise<void> {
  try {
    const { id, toStatus, newOrder, version } = message.payload;

    const currentTask = await getTaskById(id);
    if (!currentTask) {
      sendError(client.userId, 'TASK_NOT_FOUND', 'Task not found', message.id);
      return;
    }

    // Check for concurrent move conflict
    if (currentTask.version !== version) {
      // Another user moved the task concurrently
      const localMove = {
        status: toStatus,
        order: newOrder,
        timestamp: message.timestamp,
        userId: client.userId
      };

      const remoteMove = {
        status: currentTask.status,
        order: currentTask.order,
        timestamp: Date.now() - 100, // Simulated earlier move
        userId: currentTask.lastModifiedBy
      };

      const result = resolveMoveConflict(currentTask, localMove, remoteMove);

      // Apply the winning move
      await moveTask(id, result.mergedTask.status, result.mergedTask.order, currentTask.version, client.userId);

      // Send acknowledgment with conflict info
      const ack: AckMessage = {
        type: 'ack',
        id: uuidv4(),
        timestamp: Date.now(),
        userId: client.userId,
        payload: {
          originalMessageId: message.id,
          task: result.mergedTask,
          conflict: true,
          conflictNotification: result.notification,
          serverVersion: result.mergedTask
        }
      };
      sendToUser(client.userId, ack);

      // If local lost, send explicit conflict message
      if (result.winner === 'remote') {
        const conflictMsg: ConflictMessage = {
          type: 'conflict',
          id: uuidv4(),
          timestamp: Date.now(),
          userId: client.userId,
          payload: {
            taskId: id,
            notification: result.notification!,
            serverVersion: result.mergedTask
          }
        };
        sendToUser(client.userId, conflictMsg);
      }

      // Broadcast to all clients
      broadcast({
        type: 'task:move',
        id: uuidv4(),
        timestamp: Date.now(),
        userId: result.winner === 'local' ? client.userId : currentTask.lastModifiedBy,
        payload: {
          id,
          task: result.mergedTask,
          toStatus: result.mergedTask.status,
          fromStatus: currentTask.status,
          newOrder: result.mergedTask.order,
          version: result.mergedTask.version
        }
      }, client.id); // Exclude sender

      return;
    }

    // No conflict - normal move
    const result = await moveTask(id, toStatus, newOrder, version, client.userId);

    const ack: AckMessage = {
      type: 'ack',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: client.userId,
      payload: { originalMessageId: message.id, task: result.task, conflict: false }
    };
    sendToUser(client.userId, ack);

    broadcast({
      ...message,
      payload: { ...message.payload, task: result.task }
    }, client.id); // Exclude sender
  } catch (error) {
    console.error('Error moving task:', error);
    sendError(client.userId, 'MOVE_FAILED', 'Failed to move task', message.id);
  }
}


import { logToFile, logError } from '../utils/logger';

async function handleDeleteTask(message: DeleteTaskMessage, client: ClientConnection): Promise<void> {
  const logFile = 'delete_debug_log.txt';
  try {
    const { id, version } = message.payload;
    logToFile(logFile, 'Received delete request', { taskId: id, version, userId: client.userId });

    const currentTask = await getTaskById(id);
    if (!currentTask) {
      logToFile(logFile, 'Task already deleted (not found in DB)', { taskId: id });
      // Task already deleted
      const ack: AckMessage = {
        type: 'ack',
        id: uuidv4(),
        timestamp: Date.now(),
        userId: client.userId,
        payload: { originalMessageId: message.id, conflict: false }
      };
      sendToUser(client.userId, ack);
      return;
    }

    logToFile(logFile, 'Found current task', { taskId: id, currentVersion: currentTask.version, requestVersion: version });

    // Check if another user edited before delete
    if (currentTask.version !== version) {
      logToFile(logFile, 'Version mismatch detected', { current: currentTask.version, requested: version });
      // Task was modified - apply deterministic tie-breaker
      const localWins = deterministicTieBreaker(
        message.timestamp,
        Date.now() - 100, // Simulated remote timestamp
        client.userId,
        currentTask.lastModifiedBy
      );

      if (localWins) {
        logToFile(logFile, 'Tie-breaker: Local wins (proceeding with delete)');
        // Delete wins
        await deleteTask(id, currentTask.version, client.userId);
      } else {
        logToFile(logFile, 'Tie-breaker: Remote wins (delete cancelled)');
        // Edit wins - don't delete, notify user
        const ack: AckMessage = {
          type: 'ack',
          id: uuidv4(),
          timestamp: Date.now(),
          userId: client.userId,
          payload: {
            originalMessageId: message.id,
            conflict: true,
            conflictNotification: {
              type: 'conflict',
              operation: 'delete',
              reason: 'Task was modified by another user before your delete. Delete cancelled.',
              serverState: currentTask
            },
            serverVersion: currentTask
          }
        };
        sendToUser(client.userId, ack);
        return;
      }
    } else {
      logToFile(logFile, 'Versions match, proceeding with delete');
      await deleteTask(id, version, client.userId);
    }

    logToFile(logFile, 'Delete successful, sending ack and broadcast');

    const ack: AckMessage = {
      type: 'ack',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: client.userId,
      payload: { originalMessageId: message.id, conflict: false }
    };
    sendToUser(client.userId, ack);

    broadcast(message, client.id); // Exclude sender
  } catch (error) {
    logError(logFile, 'Error in handleDeleteTask', error);
    sendError(client.userId, 'DELETE_FAILED', 'Failed to delete task', message.id);
  }
}

async function handleSyncRequest(message: SyncRequestMessage, client: ClientConnection): Promise<void> {
  try {
    const tasks = await getAllTasks();

    // Get unique users
    const uniqueUsersMap = new Map<string, User>();
    clients.forEach((c) => {
      if (!uniqueUsersMap.has(c.userId)) {
        uniqueUsersMap.set(c.userId, c.user);
      }
    });
    const users = Array.from(uniqueUsersMap.values());

    const response = {
      type: 'sync:response' as const,
      id: uuidv4(),
      timestamp: Date.now(),
      userId: client.userId,
      payload: { tasks, users }
    };

    sendToUser(client.userId, response);
  } catch (error) {
    console.error('Error handling sync request:', error);
    sendError(client.userId, 'SYNC_FAILED', 'Failed to sync data', message.id);
  }
}

function sendError(userId: string, code: string, message: string, originalMessageId?: string): void {
  const errorMessage: ErrorMessage = {
    type: 'error',
    id: uuidv4(),
    timestamp: Date.now(),
    userId,
    payload: { code, message, originalMessageId }
  };
  sendToUser(userId, errorMessage);
}
