interface Props {
  message: string;
}

export function EmptyState({ message }: Props) {
  return <p className="empty-note">{message}</p>;
}
