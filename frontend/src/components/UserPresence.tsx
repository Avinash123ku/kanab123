import { useKanbanStore } from '../store/kanbanStore';

export function UserPresence() {
  const { users, currentUser } = useKanbanStore();

  // Get all online users, ensuring uniqueness (handled by backend/store, but safe to filter)
  const onlineUsers = Array.from(users.values());

  // Sort so current user is first
  onlineUsers.sort((a, b) => {
    if (a.id === currentUser?.id) return -1;
    if (b.id === currentUser?.id) return 1;
    return a.name.localeCompare(b.name);
  });

  if (onlineUsers.length === 0) {
    return <span className="text-sm text-gray-400">Offline</span>;
  }

  return (
    <div className="flex items-center gap-3">
      <span className="text-sm text-gray-500 font-medium">
        {onlineUsers.length} Online
      </span>
      <div className="flex -space-x-2">
        {onlineUsers.slice(0, 8).map((user) => {
          const isCurrentUser = user.id === currentUser?.id;
          return (
            <div
              key={user.id}
              className="relative group cursor-help"
              title={`${user.name}${isCurrentUser ? ' (You)' : ''}`}
            >
              <div
                className={`w-8 h-8 rounded-full border-2 border-white flex items-center justify-center text-xs font-bold text-white shadow-sm transition-transform hover:scale-110 hover:z-10 ${isCurrentUser ? 'ring-2 ring-offset-1 ring-blue-400' : ''}`}
                style={{ backgroundColor: user.color }}
              >
                {user.name.charAt(0).toUpperCase()}
              </div>
              {/* Online Status Dot */}
              <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 border-2 border-white rounded-full"></div>
            </div>
          );
        })}
        {onlineUsers.length > 8 && (
          <div className="w-8 h-8 rounded-full border-2 border-white bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-500 shadow-sm z-0">
            +{onlineUsers.length - 8}
          </div>
        )}
      </div>
    </div>
  );
}
