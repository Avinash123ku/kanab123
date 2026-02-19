import { useEffect, useRef, useCallback, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
  Task, TaskStatus, User, WebSocketMessage, PendingOperation, ConnectionStatus,
  CreateTaskMessage, UpdateTaskMessage, MoveTaskMessage, DeleteTaskMessage,
  SyncResponseMessage, AckMessage, ConflictMessage, ConflictNotification,
} from '../types';
import { getStoredUser } from '../utils/userUtils';

const WS_URL = import.meta.env.VITE_WS_URL || 'ws://localhost:3001/ws';
const RECONNECT_DELAY = 3000;
const MAX_RECONNECT_ATTEMPTS = 5;

interface UseWebSocketReturn {
  connectionStatus: ConnectionStatus;
  pendingCount: number;
  conflicts: ConflictNotification[];
  createTask: (title: string, description: string, status: TaskStatus, order: string) => Promise<void>;
  updateTask: (taskId: string, updates: { title?: string; description?: string }, version: number) => Promise<void>;
  moveTask: (taskId: string, fromStatus: TaskStatus, toStatus: TaskStatus, newOrder: string, version: number) => Promise<void>;
  deleteTask: (taskId: string, version: number) => Promise<void>;
  setEditingTask: (taskId: string | null) => void;
  clearConflict: (index: number) => void;
}

export function useWebSocket(
  onTasksUpdate: (tasks: Task[]) => void,
  onUserJoin: (user: User) => void,
  onUserLeave: (userId: string) => void,
  onTaskCreate: (task: Task) => void,
  onTaskUpdate: (task: Task) => void,
  onTaskDelete: (taskId: string) => void,
  currentUserId: string | null
): UseWebSocketReturn {
  const ws = useRef<WebSocket | null>(null);
  const reconnectAttempts = useRef(0);
  const reconnectTimeout = useRef<NodeJS.Timeout | null>(null);

  // Offline queue - preserves original timestamps for deterministic replay
  const pendingOperations = useRef<PendingOperation[]>([]);
  const [pendingCount, setPendingCount] = useState(0);

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [conflicts, setConflicts] = useState<ConflictNotification[]>([]);

  // Update pending count whenever queue changes
  const updatePendingCount = useCallback(() => {
    setPendingCount(pendingOperations.current.length);
  }, []);

  const connect = useCallback(() => {
    if (ws.current?.readyState === WebSocket.OPEN) return;

    setConnectionStatus('connecting');

    try {
      const user = getStoredUser();
      const wsUrlWithParams = `${WS_URL}?userId=${user.id}&name=${encodeURIComponent(user.name)}&color=${encodeURIComponent(user.color)}`;
      ws.current = new WebSocket(wsUrlWithParams);

      ws.current.onopen = () => {
        console.log('WebSocket connected');
        setConnectionStatus('connected');
        reconnectAttempts.current = 0;

        // Request sync to get current state
        const message = {
          type: 'sync:request' as const,
          id: uuidv4(),
          timestamp: Date.now(),
          userId: currentUserId || '',
          payload: {}
        };
        ws.current?.send(JSON.stringify(message));

        // Replay pending operations with ORIGINAL timestamps
        // This ensures deterministic tie-breaking works correctly
        replayPendingOperations();
      };

      ws.current.onmessage = (event) => {
        try {
          const message: WebSocketMessage = JSON.parse(event.data);
          handleMessage(message);
        } catch (error) {
          console.error('Error parsing message:', error);
        }
      };

      ws.current.onclose = () => {
        console.log('WebSocket disconnected');
        setConnectionStatus('disconnected');
        attemptReconnect();
      };

      ws.current.onerror = (error) => {
        console.error('WebSocket error:', error);
        setConnectionStatus('disconnected');
      };
    } catch (error) {
      console.error('Error creating WebSocket:', error);
      setConnectionStatus('disconnected');
      attemptReconnect();
    }
  }, [currentUserId]);

  const attemptReconnect = useCallback(() => {
    if (reconnectAttempts.current >= MAX_RECONNECT_ATTEMPTS) {
      console.error('Max reconnection attempts reached');
      return;
    }

    setConnectionStatus('reconnecting');
    reconnectAttempts.current++;

    if (reconnectTimeout.current) {
      clearTimeout(reconnectTimeout.current);
    }

    reconnectTimeout.current = setTimeout(() => {
      console.log(`Reconnecting... attempt ${reconnectAttempts.current}`);
      connect();
    }, RECONNECT_DELAY);
  }, [connect]);

  const disconnect = useCallback(() => {
    if (reconnectTimeout.current) {
      clearTimeout(reconnectTimeout.current);
    }
    if (ws.current) {
      ws.current.close();
      ws.current = null;
    }
  }, []);

  /**
   * Add operation to offline queue with original timestamp
   * This preserves the timestamp for deterministic tie-breaking on replay
   */
  const queueOperation = useCallback((message: WebSocketMessage) => {
    const operation: PendingOperation = {
      id: uuidv4(),
      message,
      timestamp: Date.now(),
      retryCount: 0,
      originalTimestamp: message.timestamp // Preserve for tie-breaking
    };

    pendingOperations.current.push(operation);
    updatePendingCount();

    console.log(`Operation queued. Queue size: ${pendingOperations.current.length}`);
  }, [updatePendingCount]);

  /**
   * Replay pending operations on reconnection
   * Uses ORIGINAL timestamps for deterministic tie-breaking
   */
  const replayPendingOperations = useCallback(async () => {
    if (pendingOperations.current.length === 0) return;

    console.log(`Replaying ${pendingOperations.current.length} pending operations...`);

    const opsToReplay = [...pendingOperations.current];
    pendingOperations.current = [];
    updatePendingCount();

    for (const op of opsToReplay) {
      if (ws.current?.readyState === WebSocket.OPEN) {
        // Use the ORIGINAL timestamp for deterministic tie-breaking
        const messageWithOriginalTimestamp = {
          ...op.message,
          timestamp: op.originalTimestamp
        };

        ws.current.send(JSON.stringify(messageWithOriginalTimestamp));
        console.log(`Replayed operation ${op.id} with original timestamp ${op.originalTimestamp}`);

        // Small delay to prevent overwhelming the server
        await new Promise(resolve => setTimeout(resolve, 50));
      } else {
        // Re-queue if connection lost again
        pendingOperations.current.push(op);
        updatePendingCount();
      }
    }
  }, [updatePendingCount]);

  const sendMessage = useCallback((message: WebSocketMessage): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (ws.current?.readyState === WebSocket.OPEN) {
        ws.current.send(JSON.stringify(message));
        resolve();
      } else {
        // Queue operation with original timestamp preserved
        queueOperation(message);
        reject(new Error('WebSocket not connected, operation queued'));
      }
    });
  }, [queueOperation]);

  const handleMessage = useCallback((message: WebSocketMessage) => {
    switch (message.type) {
      case 'user:join':
        if ('payload' in message && message.payload && 'user' in message.payload) {
          const payload = message.payload as { user: User };
          onUserJoin(payload.user);
        }
        break;

      case 'user:leave':
        onUserLeave(message.userId);
        break;

      case 'task:create':
        if ('payload' in message && message.payload && 'task' in message.payload) {
          const payload = message.payload as { task: Task };
          onTaskCreate(payload.task);
        }
        break;

      case 'task:update':
      case 'task:move':
        if ('payload' in message && message.payload && 'task' in message.payload) {
          const payload = message.payload as { task: Task };
          onTaskUpdate(payload.task);
        }
        break;

      case 'task:delete':
        if ('payload' in message && message.payload && 'id' in message.payload) {
          const payload = message.payload as { id: string };
          onTaskDelete(payload.id);
        }
        break;

      case 'sync:response':
        if ('payload' in message && message.payload) {
          const payload = message.payload as { tasks: Task[]; users: User[] };
          onTasksUpdate(payload.tasks);
          payload.users.forEach((user: User) => onUserJoin(user));
        }
        break;

      case 'ack':
        handleAck(message as AckMessage);
        break;

      case 'conflict':
        handleConflict(message as ConflictMessage);
        break;

      case 'error':
        console.error('Server error:', message);
        break;
    }
  }, [onTasksUpdate, onUserJoin, onUserLeave, onTaskCreate, onTaskUpdate, onTaskDelete]);

  /**
   * Handle acknowledgment - includes conflict notifications
   */
  const handleAck = useCallback((ack: AckMessage) => {
    const { conflict, conflictNotification, serverVersion } = ack.payload;

    if (conflict && conflictNotification) {
      console.warn('Conflict detected:', conflictNotification);

      // Show conflict to user
      setConflicts(prev => [...prev, conflictNotification]);

      // Apply server version
      if (serverVersion) {
        onTaskUpdate(serverVersion);
      }
    }
  }, [onTaskUpdate]);

  /**
   * Handle explicit conflict message
   */
  const handleConflict = useCallback((conflict: ConflictMessage) => {
    const { notification, serverVersion } = conflict.payload;

    console.warn('Received conflict message:', notification);

    // Show conflict to user
    setConflicts(prev => [...prev, notification]);

    // Apply server version
    onTaskUpdate(serverVersion);
  }, [onTaskUpdate]);

  const clearConflict = useCallback((index: number) => {
    setConflicts(prev => prev.filter((_, i) => i !== index));
  }, []);

  // Task operations with optimistic UI
  const createTask = useCallback(async (title: string, description: string, status: TaskStatus, order: string) => {
    const message: CreateTaskMessage = {
      type: 'task:create',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: currentUserId || '',
      payload: { title, description, status, order }
    };

    try {
      await sendMessage(message);
    } catch (error) {
      // Queued - will be replayed on reconnect
      console.log('Create task queued for replay');
    }
  }, [sendMessage, currentUserId]);

  const updateTask = useCallback(async (taskId: string, updates: { title?: string; description?: string }, version: number) => {
    const message: UpdateTaskMessage = {
      type: 'task:update',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: currentUserId || '',
      payload: { id: taskId, ...updates, version }
    };

    try {
      await sendMessage(message);
    } catch (error) {
      console.log('Update task queued for replay');
    }
  }, [sendMessage, currentUserId]);

  const moveTask = useCallback(async (taskId: string, fromStatus: TaskStatus, toStatus: TaskStatus, newOrder: string, version: number) => {
    const message: MoveTaskMessage = {
      type: 'task:move',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: currentUserId || '',
      payload: { id: taskId, fromStatus, toStatus, newOrder, version }
    };

    try {
      await sendMessage(message);
    } catch (error) {
      console.log('Move task queued for replay');
    }
  }, [sendMessage, currentUserId]);

  const deleteTask = useCallback(async (taskId: string, version: number) => {
    console.log('[useWebSocket] deleteTask called', { taskId, version });
    // Optimistic update
    console.log('[useWebSocket] Triggering optimistic onTaskDelete');
    onTaskDelete(taskId);

    const message: DeleteTaskMessage = {
      type: 'task:delete',
      id: uuidv4(),
      timestamp: Date.now(),
      userId: currentUserId || '',
      payload: { id: taskId, version }
    };

    console.log('[useWebSocket] Sending delete message:', message);

    try {
      await sendMessage(message);
      console.log('[useWebSocket] Delete message sent');
    } catch (error) {
      console.log('[useWebSocket] Delete task queued for replay', error);
      // If failed, we might want to revert, but for now we assume eventual consistency or replay
    }
  }, [sendMessage, currentUserId, onTaskDelete]);

  const setEditingTask = useCallback((taskId: string | null) => {
    const message = {
      type: 'user:editing' as const,
      id: uuidv4(),
      timestamp: Date.now(),
      userId: currentUserId || '',
      payload: { taskId }
    };

    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify(message));
    }
  }, [currentUserId]);

  useEffect(() => {
    connect();
    return () => disconnect();
  }, [connect, disconnect]);

  return {
    connectionStatus,
    pendingCount,
    conflicts,
    createTask,
    updateTask,
    moveTask,
    deleteTask,
    setEditingTask,
    clearConflict,
  };
}
