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
      className={`ell-panel min-h-0 flex-1 space-y-4 overflow-y-auto p-4 ${isTurnProcessing ? "animate-pulse-soft" : ""}`}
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
      {entries.map((entry) => (
        <article
          key={entry.id}
          className="rounded-lg border border-[#2A3140] bg-[#141820] p-4"
        >
          <p className="ell-title mb-2 text-sm">
            Turn {entry.turnNumber}
          </p>
          <div className="border-l-2 border-[#5A4A2A] pl-3">
            <p className="mb-3 text-sm text-[#F2EEE6]">{humanizePlayerInput(entry.playerInput)}</p>
            <p className="ell-prose text-[19px] leading-[1.7]">{entry.narration}</p>
            {entry.companionLines.length > 0 ? (
              <div className="mt-3 space-y-1 border-t border-[#2A3140] pt-2">
                {entry.companionLines.map((line, index) => (
                  <p key={`${entry.id}-companion-${index}`} className="text-sm italic text-[#8E877B]">
                    {line}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        </article>
      ))}
    </section>
  );
}
