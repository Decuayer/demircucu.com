/** One quota line: label, "used / limit" and a bar (a native <meter> for assistive technology). */
export function UsageMeter({
  label,
  used,
  limit,
  display,
}: {
  label: string;
  used: number;
  limit: number;
  /** Formatted "used / limit" text. */
  display: string;
}) {
  const ratio = limit > 0 ? Math.min(1, used / limit) : 0;
  const tone = ratio >= 1 ? "bg-destructive" : ratio >= 0.8 ? "bg-amber-500" : "bg-primary";
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">{display}</span>
      </div>
      <meter className="sr-only" min={0} max={limit} value={used} aria-label={label}>
        {display}
      </meter>
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}
