import type { SocketStatus } from '../lib/socket.ts';

interface Props {
  status: SocketStatus;
}

export function ConnectionStatus({ status }: Props) {
  const label =
    status === 'live'
      ? 'Live'
      : status === 'reconnecting'
        ? 'Reconnecting'
        : status === 'connecting'
          ? 'Connecting'
          : 'Offline';

  const variant = status === 'live' ? 'live' : status === 'offline' ? 'offline' : '';

  return (
    <span className={`status-badge ${variant}`} aria-live="polite">
      <span className="dot" aria-hidden="true" />
      {label}
    </span>
  );
}
