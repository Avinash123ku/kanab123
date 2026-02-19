import { ConnectionStatus as ConnectionStatusType } from '../types';

interface ConnectionStatusProps {
  status: ConnectionStatusType;
  pendingCount: number;
}

export function ConnectionStatus({ status, pendingCount }: ConnectionStatusProps) {
  const getStatusConfig = () => {
    switch (status) {
      case 'connected':
        return { label: 'Connected', className: 'bg-green-500 text-white' };
      case 'connecting':
        return { label: 'Connecting...', className: 'bg-yellow-500 text-white' };
      case 'reconnecting':
        return { label: 'Reconnecting...', className: 'bg-yellow-500 text-white' };
      case 'disconnected':
        return { label: 'Offline', className: 'bg-red-500 text-white' };
      default:
        return { label: 'Unknown', className: 'bg-gray-500 text-white' };
    }
  };

  const config = getStatusConfig();

  return (
    <div className="flex items-center gap-2">
      {pendingCount > 0 && (
        <span className="text-xs text-gray-500">
          {pendingCount} pending
        </span>
      )}
      <span className={`px-2 py-1 text-xs rounded-full ${config.className}`}>
        {config.label}
      </span>
    </div>
  );
}
