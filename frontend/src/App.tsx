import { useCallback } from 'react';
import { KanbanBoard } from './components/KanbanBoard';
import { ConflictNotifications } from './components/ConflictNotifications';
import { useKanbanStore } from './store/kanbanStore';
import { useWebSocket } from './hooks/useWebSocket';
import { Task, User } from './types';

function App() {
  const { 
    setTasks, 
    addUser, 
    removeUser, 
    updateTask, 
    deleteTask,
    currentUser 
  } = useKanbanStore();

  const onTasksUpdate = useCallback((tasks: Task[]) => {
    setTasks(tasks);
  }, [setTasks]);

  const onUserJoin = useCallback((user: User) => {
    addUser(user);
  }, [addUser]);

  const onUserLeave = useCallback((userId: string) => {
    removeUser(userId);
  }, [removeUser]);

  const onTaskUpdate = useCallback((task: Task) => {
    updateTask(task.id, task);
  }, [updateTask]);

  const onTaskDelete = useCallback((taskId: string) => {
    deleteTask(taskId);
  }, [deleteTask]);

  const { 
    connectionStatus, 
    pendingCount, 
    conflicts, 
    clearConflict 
  } = useWebSocket(
    onTasksUpdate,
    onUserJoin,
    onUserLeave,
    onTaskUpdate,
    onTaskDelete,
    currentUser?.id || null
  );

  return (
    <div className="h-screen flex flex-col">
      <ConflictNotifications conflicts={conflicts} onClear={clearConflict} />
      <KanbanBoard 
        connectionStatus={connectionStatus} 
        pendingCount={pendingCount} 
      />
    </div>
  );
}

export default App;
