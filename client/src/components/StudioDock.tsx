type DockItem = {
  id: string;
  label: string;
  icon: string;
  active?: boolean;
  onClick: () => void;
};

export function StudioDock(props: { items: DockItem[] }) {
  return (
    <div className="fixed bottom-5 left-5 z-40">
      <div className="rounded-2xl border border-[var(--ell-border)] bg-[color-mix(in_srgb,var(--ell-surface)_88%,transparent)] p-2 backdrop-blur">
        <p className="mb-2 px-1 text-[10px] uppercase tracking-[0.2em] text-[var(--ell-text-muted)]">
          Studio Dock
        </p>
        <div className="flex items-center gap-1">
          {props.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`group inline-flex flex-col items-center gap-1 rounded-xl border px-2.5 py-2 text-[10px] transition ${
                item.active
                  ? "border-[var(--ell-gold)] text-[var(--ell-gold)]"
                  : "border-[var(--ell-border)] text-[var(--ell-text-soft)] hover:border-[var(--ell-border-accent)]"
              }`}
              title={item.label}
              aria-label={item.label}
            >
              <span className="text-sm leading-none">{item.icon}</span>
              <span className="uppercase tracking-[0.12em]">{item.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
