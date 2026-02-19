import { ConflictNotification } from '../types';

interface ConflictNotificationsProps {
  conflicts: ConflictNotification[];
  onClear: (index: number) => void;
}

export function ConflictNotifications({ conflicts, onClear }: ConflictNotificationsProps) {
  if (conflicts.length === 0) return null;
  
  return (
    <div className="fixed top-4 right-4 z-50 space-y-2">
      {conflicts.map((conflict, index) => (
        <div
          key={index}
          className="bg-yellow-50 border-l-4 border-yellow-400 p-4 rounded shadow-lg max-w-md"
        >
          <div className="flex items-start justify-between">
            <div>
              <h4 className="font-semibold text-yellow-800">
                Conflict Detected
              </h4>
              <p className="text-sm text-yellow-700 mt-1">
                {conflict.reason}
              </p>
              {conflict.conflictingFields && (
                <p className="text-xs text-yellow-600 mt-1">
                  Conflicting fields: {conflict.conflictingFields.join(', ')}
                </p>
              )}
            </div>
            <button
              onClick={() => onClear(index)}
              className="text-yellow-600 hover:text-yellow-800 ml-4"
            >
              ×
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
