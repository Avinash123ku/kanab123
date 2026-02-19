import { useState, useCallback } from 'react';
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Task, TaskStatus, ConnectionStatus } from '../types';
import { useKanbanStore } from '../store/kanbanStore';
import { useWebSocket } from '../hooks/useWebSocket';
import { generateFractionalIndex } from '../utils/fractionalIndexing';
import { KanbanColumn } from './KanbanColumn';
import { TaskCard } from './TaskCard';
import { ConnectionStatus as ConnectionStatusComponent } from './ConnectionStatus';
import { UserPresence } from './UserPresence';

const COLUMNS: { id: TaskStatus; title: string; color: string }[] = [
  { id: 'todo', title: 'To Do', color: '#3B82F6' },
  { id: 'in-progress', title: 'In Progress', color: '#F59E0B' },
  { id: 'done', title: 'Done', color: '#10B981' },
];

interface KanbanBoardProps {
  connectionStatus: ConnectionStatus;
  pendingCount: number;
}

export function KanbanBoard({ connectionStatus, pendingCount }: KanbanBoardProps) {
  const [activeTask, setActiveTask] = useState<Task | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskColumn, setNewTaskColumn] = useState<TaskStatus | null>(null);
  
  const { tasks, getTasksByStatus, currentUser } = useKanbanStore();
  const { createTask, moveTask } = useWebSocket(
    () => {},
    () => {},
    () => {},
    () => {},
    () => {},
    currentUser?.id || null
  );
  
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );
  
  const handleDragStart = (event: any) => {
    const taskId = event.active.id as string;
    const task = tasks.find((t) => t.id === taskId);
    if (task) setActiveTask(task);
  };
  
  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);
    
    if (!over) return;
    
    const activeId = active.id as string;
    const overId = over.id as string;
    
    if (activeId === overId) return;
    
    const activeTask = tasks.find((t) => t.id === activeId);
    if (!activeTask) return;
    
    // Check if dropping on a column
    const column = COLUMNS.find((col) => col.id === overId);
    if (column) {
      if (activeTask.status !== column.id) {
        const columnTasks = getTasksByStatus(column.id);
        const newOrder = generateFractionalIndex(
          columnTasks[columnTasks.length - 1]?.order || null,
          null
        );
        moveTask(activeTask.id, activeTask.status, column.id, newOrder, activeTask.version);
      }
      return;
    }
    
    // Dropping on a task
    const overTask = tasks.find((t) => t.id === overId);
    if (overTask && activeTask.status === overTask.status) {
      const columnTasks = getTasksByStatus(activeTask.status);
      const overIndex = columnTasks.findIndex((t) => t.id === overId);
      
      let newOrder: string;
      if (overIndex === 0) {
        newOrder = generateFractionalIndex(null, columnTasks[0]?.order || null);
      } else {
        newOrder = generateFractionalIndex(
          columnTasks[overIndex - 1]?.order || null,
          columnTasks[overIndex]?.order || null
        );
      }
      
      moveTask(activeTask.id, activeTask.status, overTask.status, newOrder, activeTask.version);
    } else if (overTask) {
      const columnTasks = getTasksByStatus(overTask.status);
      const newOrder = generateFractionalIndex(
        columnTasks[columnTasks.length - 1]?.order || null,
        null
      );
      moveTask(activeTask.id, activeTask.status, overTask.status, newOrder, activeTask.version);
    }
  };
  
  const handleCreateTask = async (columnId: TaskStatus) => {
    if (!newTaskTitle.trim()) return;
    
    const columnTasks = getTasksByStatus(columnId);
    const lastOrder = columnTasks[columnTasks.length - 1]?.order;
    const order = generateFractionalIndex(lastOrder || null, null);
    
    try {
      await createTask(newTaskTitle.trim(), '', columnId, order);
      setNewTaskTitle('');
      setNewTaskColumn(null);
    } catch (error) {
      console.error('Failed to create task:', error);
    }
  };
  
  return (
    <div className="flex flex-col h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Kanban Board</h1>
            <p className="text-sm text-gray-500 mt-1">
              {currentUser ? (
                <span className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full" style={{ backgroundColor: currentUser.color }} />
                  You are {currentUser.name}
                </span>
              ) : (
                'Connecting...'
              )}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <UserPresence />
            <ConnectionStatusComponent status={connectionStatus} pendingCount={pendingCount} />
          </div>
        </div>
      </header>
      
      {/* Board */}
      <div className="flex-1 overflow-x-auto overflow-y-hidden p-6">
        <DndContext
          sensors={sensors}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="flex gap-6 h-full min-w-max">
            {COLUMNS.map((column) => (
              <KanbanColumn
                key={column.id}
                id={column.id}
                title={column.title}
                color={column.color}
                tasks={getTasksByStatus(column.id)}
                newTaskTitle={newTaskColumn === column.id ? newTaskTitle : ''}
                setNewTaskTitle={(value) => {
                  setNewTaskTitle(value);
                  setNewTaskColumn(column.id);
                }}
                onCreateTask={() => handleCreateTask(column.id)}
              />
            ))}
          </div>
          
          <DragOverlay>
            {activeTask ? <TaskCard task={activeTask} isOverlay /> : null}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  );
}
