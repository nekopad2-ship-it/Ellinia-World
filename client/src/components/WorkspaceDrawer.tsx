import type { ReactNode } from "react";

export function WorkspaceDrawer(props: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { open, title, subtitle, onClose, children } = props;
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" role="dialog" aria-modal="true">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close drawer"
        className="flex-1 cursor-default"
      />
      <aside className="h-full w-full max-w-[820px] border-l border-[var(--ell-border)] bg-[var(--ell-surface)] shadow-2xl">
        <header className="flex items-start justify-between border-b border-[var(--ell-border)] px-6 py-5">
          <div>
            <p className="ell-kicker">Workspace</p>
            <h2 className="ell-title mt-1 text-xl">{title}</h2>
            {subtitle ? <p className="mt-1 text-sm text-[var(--ell-text-muted)]">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="ell-btn-secondary px-3 py-1.5 text-xs">
            Close
          </button>
        </header>
        <div className="h-[calc(100vh-105px)] overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}
