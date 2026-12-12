interface EmptyWorkspaceProps {
  icon: string;
  title: string;
  description: string;
  detail?: string;
}

export function EmptyWorkspace({
  icon,
  title,
  description,
  detail
}: EmptyWorkspaceProps) {
  return (
    <div className="empty-workspace">
      <div className="empty-workspace-icon" aria-hidden="true">{icon}</div>
      <h3>{title}</h3>
      <p>{description}</p>
      {detail && <span className="empty-workspace-detail">{detail}</span>}
    </div>
  );
}
