/**
 * Placeholder panel for routes that exist in the scaffold but are built in a
 * later step of the implementation plan. Keeps the app navigable without
 * pretending a feature is finished.
 */
export function ComingNext({
  step,
  items,
}: {
  step: string;
  items: readonly string[];
}) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8">
      <p className="font-mono text-xs uppercase tracking-widest text-brand-700">
        {step}
      </p>
      <p className="mt-2 text-sm text-slate-600">
        This screen is scaffolded but not implemented yet. It will contain:
      </p>
      <ul className="mt-4 space-y-2">
        {items.map((item) => (
          <li key={item} className="flex gap-3 text-sm text-slate-700">
            <span
              aria-hidden
              className="mt-1.5 size-1.5 shrink-0 rounded-full bg-slate-400"
            />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
