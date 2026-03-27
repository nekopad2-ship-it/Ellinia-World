import { useEffect, useRef } from "react";
import { useGameStore } from "./gameStore";

function humanizePlayerInput(input: string): string {
  const normalized = input.trim();
  const map: Record<string, string> = {
    attack: "Attack",
    "use-item": "Used Item",
    "use-skill": "Used Skill",
    "call-for-help": "Called for Help",
    travel: "Travelled",
    rest: "Rested"
  };

  if (normalized.startsWith("Action:")) {
    const action = normalized.replace("Action:", "").trim();
    return map[action] ?? normalized;
  }
  return normalized;
}

export function StoryFeed() {
  const entries = useGameStore((state) => state.storyEntries);
  const isGameOver = useGameStore((state) => state.isGameOver);
  const isTurnProcessing = useGameStore((state) => state.isTurnProcessing);
  const containerRef = useRef<HTMLDivElement>(null);
  const previousLengthRef = useRef(0);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const hadEntries = previousLengthRef.current;
    if (entries.length > hadEntries && hadEntries > 0) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    } else {
      container.scrollTop = container.scrollHeight;
    }
    previousLengthRef.current = entries.length;
  }, [entries]);

  return (
    <section
      ref={containerRef}
      className={`ell-panel min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-6 ${isTurnProcessing ? "animate-pulse-soft" : ""}`}
    >
      {isGameOver ? (
        <article className="rounded-lg border border-[#8F232B] bg-[#2B1316]/60 p-4">
          <p className="ell-title text-sm text-[#E2A8AD]">
            Your journey has ended. Load a campaign to continue.
          </p>
        </article>
      ) : null}
      {entries.length === 0 ? (
        <article className="rounded-lg border border-[#2A3140] bg-[#141820] p-4">
          <p className="ell-title mb-2 text-sm">Welcome</p>
          <p className="ell-prose text-base leading-relaxed">
            The air is still. Take your first action to begin this campaign.
          </p>
        </article>
      ) : null}
      {entries.map((entry, index) => (
        <div key={entry.id}>
          <article className="mb-6 rounded-lg border border-[#2A3140] bg-[#141820] p-4">
            <div className="mb-2">
              <p className="text-xs uppercase tracking-[0.2em] text-[#8E877B]">Turn {entry.turnNumber}</p>
              <p className="text-sm font-semibold text-[#E3C98B]">
                {humanizePlayerInput(entry.playerInput)}
              </p>
            </div>
            <div className="border-l-2 border-[#5A4A2A] pl-3">
              <p className="ell-prose text-[19px]" style={{ lineHeight: 1.8 }}>
                {entry.narration}
              </p>
              {entry.companionLines.length > 0 ? (
                <div className="mt-3 space-y-1 border-t border-[#2A3140] pt-2">
                  {entry.companionLines.map((line, lineIndex) => (
                    <p key={`${entry.id}-companion-${lineIndex}`} className="text-sm italic text-[#8E877B]">
                      {line}
                    </p>
                  ))}
                </div>
              ) : null}
            </div>
          </article>
          {index < entries.length - 1 ? (
            <div style={{ borderTop: "1px solid #1A2030", margin: "0 24px 24px 24px" }} />
          ) : null}
        </div>
      ))}
    </section>
  );
}
