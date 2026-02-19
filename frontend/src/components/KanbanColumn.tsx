import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Task, TaskStatus } from '../types';
import { TaskCard } from './TaskCard';

interface KanbanColumnProps {
  id: TaskStatus;
  title: string;
  color: string;
  tasks: Task[];
  newTaskTitle: string;
  setNewTaskTitle: (value: string) => void;
  onCreateTask: () => void;
}

export function KanbanColumn({
  id,
  title,
  color,
  tasks,
  newTaskTitle,
  setNewTaskTitle,
  onCreateTask,
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id });
  
  return (
    <div
      ref={setNodeRef}
      className={`
        flex flex-col w-80 min-w-80 h-full rounded-lg bg-gray-100 border-2
        ${isOver ? 'border-blue-400 bg-blue-50' : 'border-transparent'}
        transition-colors duration-200
      `}
    >
      {/* Column Header */}
      <div
        className="flex items-center justify-between px-4 py-3 rounded-t-lg"
        style={{ backgroundColor: color }}
      >
        <div className="flex items-center gap-2">
          <h3 className="font-semibold text-white">{title}</h3>
          <span className="bg-white/20 text-white text-xs px-2 py-0.5 rounded-full">
            {tasks.length}
          </span>
        </div>
      </div>
      
      {/* Task List */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
        </SortableContext>
        
        {/* Add Task Input */}
        <div className="mt-2">
          <input
            type="text"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onCreateTask();
              }
            }}
            placeholder="+ Add a task"
            className="w-full px-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        
        {tasks.length === 0 && !newTaskTitle && (
          <div className="text-center py-8 text-gray-400 text-sm">
            No tasks yet
          </div>
        )}
      </div>
    </div>
  );
}
