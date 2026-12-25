/** How many reports from visitors are waiting, next to the way to them. */
export function ReportBadge({ count }: { count: number }) {
  if (!count) return null;
  const label = `Сообщения об ошибках: ${count}`;
  return (
    <span className="ts-report-badge" role="img" title={label} aria-label={label}>
      {count}
    </span>
  );
}
