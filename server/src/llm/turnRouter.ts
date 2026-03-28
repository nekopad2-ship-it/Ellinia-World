import type { PlayerIntent, TurnInputMode, TurnRouteResult } from "@ellinia/shared";

type AddresseeCandidate = {
  id: string;
  name: string;
  type: "active-character" | "companion";
};

type RouteTurnArgs = {
  intent: PlayerIntent;
  addresseeCandidates: AddresseeCandidate[];
  defaultInputMode?: TurnInputMode;
};

const mechanicalKeywordHints: Array<{
  pattern: RegExp;
  hint: NonNullable<TurnRouteResult["mechanicalIntentHint"]>;
}> = [
  { pattern: /\b(attack|hit|strike|slash|stab|shoot|kill)\b/i, hint: "attack" },
  { pattern: /\b(run|retreat|escape)\b/i, hint: "run" },
  { pattern: /\b(hide|stealth|sneak)\b/i, hint: "hide" },
  { pattern: /\b(use\s+item|drink|consume|potion|elixir|antidote)\b/i, hint: "use-item" },
  { pattern: /\b(use\s+skill|cast|spell|ability)\b/i, hint: "use-skill" },
  { pattern: /\b(equip|wear|swap\s+gear)\b/i, hint: "equip" },
  { pattern: /\b(craft|forge|brew|smith|make)\b/i, hint: "craft" },
  { pattern: /\b(talk|speak|ask|tell|say\s+to)\b/i, hint: "talk" },
  { pattern: /\b(inspect|check|look\s+at|examine|analyze)\b/i, hint: "inspect" },
  { pattern: /\b(give|hand\s+over|offer)\b/i, hint: "give" },
  { pattern: /\b(rest|sleep|recover)\b/i, hint: "rest" },
  { pattern: /\b(travel|go\s+to|move\s+to|head\s+to)\b/i, hint: "travel" },
  { pattern: /\b(help|assist|aid|call\s+for\s+help)\b/i, hint: "call-for-help" }
];

const conversationPatterns = [
  /\b(are you|you okay|how are you|what now|stay close|wait here)\b/i,
  /\b(i think|i feel|i remember|i want to|i need to)\b/i,
  /[?!]$/,
  /\b(thank you|sorry|please|hello|hi)\b/i
];

const hybridConnectorPattern = /\b(and|while|then|as|after)\b/i;
const strongTravelCommandPattern = /^\s*(travel|go|move|head)\s+(to|toward|towards)\b/i;
const travelPlanningPatterns = [
  /\b(should|could|can|maybe|might|let'?s|let us|we)\b/i,
  /\?$/
];

function resolveInputMode(intent: PlayerIntent, fallback?: TurnInputMode): TurnInputMode {
  if (intent.inputMode) return intent.inputMode;
  if (fallback) return fallback;
  if (intent.source === "button" || intent.source === "command-word") return "act";
  return "free-story";
}

function detectAddressee(rawText: string, candidates: AddresseeCandidate[]): string | null {
  const lower = rawText.toLowerCase();
  for (const candidate of candidates) {
    const escapedName = candidate.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const namePattern = new RegExp(`\\b${escapedName}\\b`, "i");
    if (namePattern.test(lower)) {
      return candidate.id;
    }
  }
  return null;
}

function mechanicalHintFromText(rawText: string): NonNullable<TurnRouteResult["mechanicalIntentHint"]> | null {
  for (const entry of mechanicalKeywordHints) {
    if (entry.pattern.test(rawText)) return entry.hint;
  }
  return null;
}

export async function routeTurn(args: RouteTurnArgs): Promise<TurnRouteResult> {
  const inputMode = resolveInputMode(args.intent, args.defaultInputMode);
  const rawText = args.intent.rawText?.trim() ?? "";
  const addresseeHint = rawText ? detectAddressee(rawText, args.addresseeCandidates) : null;

  if (args.intent.source === "button" || args.intent.source === "command-word") {
    return {
      resolvedMode: "mechanical",
      confidence: "high",
      addresseeHint,
      mechanicalIntentHint: args.intent.actionType,
      reasonCodes: ["source-explicit-action"]
    };
  }

  if (!rawText) {
    return {
      resolvedMode: inputMode === "act" ? "mechanical" : "conversation",
      confidence: "low",
      addresseeHint,
      mechanicalIntentHint: inputMode === "act" ? args.intent.actionType : null,
      reasonCodes: ["empty-freeform-fallback"]
    };
  }

  const mechanicalIntentHint = mechanicalHintFromText(rawText);
  const hasMechanicalSignal = Boolean(mechanicalIntentHint);
  const hasConversationSignal = conversationPatterns.some((pattern) => pattern.test(rawText));
  const hasHybridConnector = hybridConnectorPattern.test(rawText);

  const reasonCodes: string[] = [];
  if (hasMechanicalSignal) reasonCodes.push("mechanical-keyword-detected");
  if (hasConversationSignal) reasonCodes.push("conversation-signal-detected");
  if (hasHybridConnector) reasonCodes.push("hybrid-connector-detected");
  if (addresseeHint) reasonCodes.push("addressee-detected");
  reasonCodes.push(`input-mode-${inputMode}`);

  if (inputMode === "say") {
    if (mechanicalIntentHint === "travel") {
      const hasPlanningSignal = travelPlanningPatterns.some((pattern) => pattern.test(rawText));
      const isStrongTravelCommand =
        strongTravelCommandPattern.test(rawText) && !rawText.trim().endsWith("?");

      if (!isStrongTravelCommand || hasPlanningSignal) {
        return {
          resolvedMode: "conversation",
          confidence: hasPlanningSignal ? "high" : "medium",
          addresseeHint,
          mechanicalIntentHint: null,
          reasonCodes: [...reasonCodes, "say-mode-travel-planning-bias"]
        };
      }

      return {
        resolvedMode: "hybrid",
        confidence: "high",
        addresseeHint,
        mechanicalIntentHint,
        reasonCodes: [...reasonCodes, "say-mode-explicit-travel-command"]
      };
    }

    if (hasMechanicalSignal && hasConversationSignal) {
      return {
        resolvedMode: "hybrid",
        confidence: "medium",
        addresseeHint,
        mechanicalIntentHint,
        reasonCodes
      };
    }
    if (hasMechanicalSignal) {
      return {
        resolvedMode: "hybrid",
        confidence: "low",
        addresseeHint,
        mechanicalIntentHint,
        reasonCodes: [...reasonCodes, "say-mode-conversation-bias"]
      };
    }
    return {
      resolvedMode: "conversation",
      confidence: hasConversationSignal ? "high" : "medium",
      addresseeHint,
      mechanicalIntentHint: null,
      reasonCodes
    };
  }

  if (inputMode === "act") {
    if (hasMechanicalSignal && hasConversationSignal) {
      return {
        resolvedMode: "hybrid",
        confidence: "medium",
        addresseeHint,
        mechanicalIntentHint,
        reasonCodes
      };
    }
    return {
      resolvedMode: "mechanical",
      confidence: hasMechanicalSignal ? "high" : "medium",
      addresseeHint,
      mechanicalIntentHint: mechanicalIntentHint ?? args.intent.actionType,
      reasonCodes
    };
  }

  if ((hasMechanicalSignal && hasConversationSignal) || (hasMechanicalSignal && hasHybridConnector)) {
    return {
      resolvedMode: "hybrid",
      confidence: "medium",
      addresseeHint,
      mechanicalIntentHint,
      reasonCodes
    };
  }

  if (hasMechanicalSignal) {
    return {
      resolvedMode: "mechanical",
      confidence: "medium",
      addresseeHint,
      mechanicalIntentHint,
      reasonCodes
    };
  }

  return {
    resolvedMode: "conversation",
    confidence: hasConversationSignal ? "high" : "low",
    addresseeHint,
    mechanicalIntentHint: null,
    reasonCodes: hasConversationSignal
      ? reasonCodes
      : [...reasonCodes, "conversation-biased-fallback"]
  };
}
