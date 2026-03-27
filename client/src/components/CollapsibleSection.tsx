import { ReactNode } from "react";

type CollapsibleSectionProps = {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;
};

export function CollapsibleSection({
  title,
  isOpen,
  onToggle,
  children
}: CollapsibleSectionProps) {
  return (
    <section className="rounded-xl border border-[#2A3140] bg-[#1A1F28]">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-[#F2EEE6]"
      >
        <span className="ell-kicker text-xs uppercase tracking-[0.2em] text-[#8E877B]">{title}</span>
        <span className="text-[#8E877B]">{isOpen ? "-" : "+"}</span>
      </button>
      {isOpen ? (
        <div className="border-t border-[#2A3140] p-3 text-sm text-[#C8C0B2]">{children}</div>
      ) : null}
    </section>
  );
}
