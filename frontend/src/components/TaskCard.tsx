import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Task } from '../types';
import { useKanbanStore } from '../store/kanbanStore';
import { useWebSocket } from '../hooks/useWebSocket';

interface TaskCardProps {
  task: Task;
  isOverlay?: boolean;
}

export function TaskCard({ task, isOverlay = false }: TaskCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editDescription, setEditDescription] = useState(task.description);

  const { users, currentUser, deleteTask: storeDeleteTask } = useKanbanStore();
  const { updateTask, deleteTask: wsDeleteTask, setEditingTask } = useWebSocket(
    () => { },
    () => { },
    () => { },
    () => { },
    () => { },
    storeDeleteTask,
    currentUser?.id || null
  );

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    data: { type: 'task', task },
    disabled: isEditing,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    zIndex: isOverlay ? 50 : 'auto',
  };

  const editingUsers = Array.from(users.values()).filter(
    (u) => u.id !== currentUser?.id && u.editingTaskId === task.id
  );

  const handleSave = async () => {
    if (editTitle.trim()) {
      try {
        await updateTask(task.id, {
          title: editTitle.trim(),
          description: editDescription.trim(),
        }, task.version);
      } catch (error) {
        console.error('Failed to update task:', error);
      }
    }
    setIsEditing(false);
    setEditingTask(null);
  };

  const handleCancel = () => {
    setEditTitle(task.title);
    setEditDescription(task.description);
    setIsEditing(false);
    setEditingTask(null);
  };

  const handleDelete = async () => {
    if (confirm('Delete this task?')) {
      console.log('[TaskCard] Delete confirmed for task:', task.id);
      try {
        console.log('[TaskCard] Calling deleteTask hook...');
        await wsDeleteTask(task.id, task.version);
        console.log('[TaskCard] deleteTask hook resolved');
      } catch (error) {
        console.error('[TaskCard] Failed to delete task:', error);
      }
    } else {
      console.log('[TaskCard] Delete cancelled by user');
    }
  };

  if (isEditing) {
    return (
      <div className="bg-white p-3 rounded-lg border-2 border-blue-400 shadow-md space-y-2">
        <input
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          className="w-full px-2 py-1 text-sm font-medium border border-gray-300 rounded"
          autoFocus
        />
        <textarea
          value={editDescription}
          onChange={(e) => setEditDescription(e.target.value)}
          rows={2}
          className="w-full px-2 py-1 text-sm border border-gray-300 rounded resize-none"
          placeholder="Description"
        />
        <div className="flex justify-end gap-2">
          <button
            onClick={handleCancel}
            className="px-2 py-1 text-xs text-gray-600 hover:bg-gray-100 rounded"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-2 py-1 text-xs bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Save
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`
        group relative bg-white p-3 rounded-lg border border-gray-200 shadow-sm
        ${isDragging ? 'shadow-lg' : 'hover:shadow-md'}
        cursor-grab active:cursor-grabbing
        transition-shadow duration-200
      `}
      {...attributes}
      {...listeners}
    >
      <div className="flex items-start justify-between gap-2">
        <h4
          className="font-medium text-sm flex-1 cursor-pointer"
          onClick={() => {
            setIsEditing(true);
            setEditingTask(task.id);
          }}
        >
          {task.title}
        </h4>
        <button
          onClick={handleDelete}
          className="opacity-0 group-hover:opacity-100 text-red-500 hover:text-red-600 text-xs"
        >
          ×
        </button>
      </div>

      {task.description && (
        <p className="text-xs text-gray-600 mt-1 line-clamp-2">{task.description}</p>
      )}

      {/* Editing indicator */}
      {editingUsers.length > 0 && (
        <div className="absolute -top-2 -right-2 flex -space-x-1">
          {editingUsers.map((user) => (
            <div
              key={user.id}
              className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center text-[8px] font-bold text-white"
              style={{ backgroundColor: user.color }}
              title={`${user.name} is editing`}
            >
              {user.name.charAt(0)}
            </div>
          ))}
        </div>
      )}

      <div className="absolute bottom-1 right-1 text-[8px] text-gray-300">
        v{task.version}
      </div>
    </div>
  );
}
