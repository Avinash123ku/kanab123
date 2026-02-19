import { create } from 'zustand';
import { Task, TaskStatus, User } from '../types';

interface KanbanState {
  tasks: Task[];
  users: Map<string, User>;
  currentUser: User | null;

  setTasks: (tasks: Task[]) => void;
  addTask: (task: Task) => void;
  updateTask: (taskId: string, updates: Partial<Task>) => void;
  deleteTask: (taskId: string) => void;
  moveTask: (taskId: string, newStatus: TaskStatus, newOrder: string) => void;

  setCurrentUser: (user: User) => void;
  addUser: (user: User) => void;
  removeUser: (userId: string) => void;

  getTasksByStatus: (status: TaskStatus) => Task[];
  getTaskById: (id: string) => Task | undefined;
}

export const useKanbanStore = create<KanbanState>((set, get) => ({
  tasks: [],
  users: new Map(),
  currentUser: null,

  setTasks: (tasks) => set({ tasks }),

  addTask: (task) => set((state) => ({
    tasks: [...state.tasks, task]
  })),

  updateTask: (taskId, updates) => set((state) => ({
    tasks: state.tasks.map((task) =>
      task.id === taskId ? { ...task, ...updates, version: task.version + 1 } : task
    )
  })),

  deleteTask: (taskId) => set((state) => {
    console.log('[KanbanStore] Deleting task:', taskId);
    return {
      tasks: state.tasks.filter((task) => task.id !== taskId)
    };
  }),

  moveTask: (taskId, newStatus, newOrder) => set((state) => ({
    tasks: state.tasks.map((task) =>
      task.id === taskId
        ? { ...task, status: newStatus, order: newOrder, version: task.version + 1 }
        : task
    )
  })),

  setCurrentUser: (user) => set({ currentUser: user }),

  addUser: (user) => set((state) => {
    const newUsers = new Map(state.users);
    newUsers.set(user.id, user);
    return { users: newUsers };
  }),

  removeUser: (userId) => set((state) => {
    const newUsers = new Map(state.users);
    newUsers.delete(userId);
    return { users: newUsers };
  }),

  getTasksByStatus: (status) => {
    return get()
      .tasks
      .filter((task) => task.status === status)
      .sort((a, b) => parseFloat(a.order) - parseFloat(b.order));
  },

  getTaskById: (id) => get().tasks.find((task) => task.id === id),
}));

// Initialize user from storage
import { getStoredUser } from '../utils/userUtils';
const storedUser = getStoredUser();
useKanbanStore.getState().setCurrentUser(storedUser);
