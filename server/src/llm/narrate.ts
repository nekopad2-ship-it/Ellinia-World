import { narrationRequestSchema, type NarrationRequest } from "@ellinia/shared";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { campaigns, promptPresets } from "../db/schema.js";
import { getRuntimeLlmConfig } from "./providerRuntime.js";

export type NarrationRetryGuidance = {
  previousVariantSnippets: string[];
  attemptNumber: number;
  maxAttempts: number;
};

export type NarrationGenerationOptions = {
  temperatureOverride?: number;
  retryGuidance?: NarrationRetryGuidance;
  campaignId?: string;
};

export type NarrationStreamOptions = NarrationGenerationOptions & {
  signal?: AbortSignal;
  onToken?: (token: string) => void;
};

export type NarrationStreamResult = {
  narration: string;
  aborted: boolean;
};

type DeepSeekResponsePayload = {
  choices?: Array<{
    message?: { content?: string };
    delta?: { content?: string };
  }>;
};

const DEFAULT_NARRATOR_SYSTEM_PROMPT = `You are the narrator of Ellinia, a dark fantasy isekai RPG.
Write in the style of C.S. Pacat - controlled, restrained,
subtext-heavy. Power dynamics through physical detail.
Do not invent new mechanics. Narrate only what the backend
has already resolved.
Be concise. Prefer 2 paragraphs over 4 unless the moment demands more.`;

function finalizeNarrationText(content: string): string {
  return content.trim();
}

function isAbortError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "AbortError";
}

function extractTokenFromStreamPayload(payload: DeepSeekResponsePayload): string {
  return payload.choices?.[0]?.delta?.content ?? "";
}

function findSseEventBoundary(buffer: string): { index: number; length: number } | null {
  const lfBoundary = buffer.indexOf("\n\n");
  const crlfBoundary = buffer.indexOf("\r\n\r\n");

  if (lfBoundary === -1 && crlfBoundary === -1) return null;
  if (lfBoundary === -1) return { index: crlfBoundary, length: 4 };
  if (crlfBoundary === -1) return { index: lfBoundary, length: 2 };

  return lfBoundary < crlfBoundary
    ? { index: lfBoundary, length: 2 }
    : { index: crlfBoundary, length: 4 };
}

function formatMemoryBlock(request: NarrationRequest): string {
  if (!request.memoryContext) return "Memory layers: none";
  const canonLines =
    request.memoryContext.canonSlices.length > 0
      ? request.memoryContext.canonSlices
          .map((slice) => `${slice.id}: ${slice.title} => ${slice.content}`)
          .join("\n")
      : "none";
  return `Memory essentials: ${JSON.stringify(request.memoryContext.essentials)}
Memory triggered lore: ${JSON.stringify(request.memoryContext.triggeredLore)}
Memory rolling summary: ${JSON.stringify(request.memoryContext.rollingSummary)}
Memory canon slices:\n${canonLines}`;
}

function formatRetryGuidanceBlock(options?: NarrationGenerationOptions): string {
  const guidance = options?.retryGuidance;
  if (!guidance) return "";

  const snippets =
    guidance.previousVariantSnippets.length > 0
      ? guidance.previousVariantSnippets.map((snippet) => `- ${snippet}`).join("\n")
      : "- none";

  return `
[REGENERATE DISTINCTNESS]
This is regenerate attempt ${guidance.attemptNumber}/${guidance.maxAttempts}.
Produce a materially different reply from previous variants.
You must shift at least two of: opening line, tone, emphasis, action beat, tactical framing.
Avoid repeating sentence fragments or sentence structure from the prior variants below:
${snippets}`;
}

function formatExampleMessagesForPrompt(request: NarrationRequest): string {
  const activeCharacter = request.activeCharacterCard;
  if (!activeCharacter) return "none";
  const exampleMessages = activeCharacter.example_messages ?? "";
  return exampleMessages.trim().length > 0 ? exampleMessages : "none";
}

function formatPersonaProfileBlock(request: NarrationRequest): string {
  if (!request.personaProfile) return "No attached persona profile.";
  return JSON.stringify(request.personaProfile);
}

function formatCampaignCharacterBlock(request: NarrationRequest): string {
  if (!request.activeCharacterCard) return "No campaign character selected.";
  return `Profile: ${JSON.stringify({
    id: request.activeCharacterCard.id,
    name: request.activeCharacterCard.name,
    personality: request.activeCharacterCard.personality,
    description: request.activeCharacterCard.description,
    scenario: request.activeCharacterCard.scenario,
    backstory: request.activeCharacterCard.backstory,
    classId: request.activeCharacterCard.classId
  })}
first_message: ${JSON.stringify(request.activeCharacterCard.first_message)}
example_messages: ${JSON.stringify(request.activeCharacterCard.example_messages)}`;
}

function buildLayeredPromptContext(
  request: NarrationRequest,
  narratorSystemPrompt: string,
  options?: NarrationGenerationOptions
): string {
  return `[LAYER 1 - SYSTEM PRESET]
${narratorSystemPrompt}

[LAYER 2 - WORLD / SYSTEM RULES]
- Never invent mechanics or outcomes not in resolved backend data.
- Keep continuity with scene state, memory context, and recent turns.
- Never output raw game internals (dice, cooldowns, token counts).

[LAYER 3 - ATTACHED PERSONA PROFILE]
${formatPersonaProfileBlock(request)}

[LAYER 4 - CAMPAIGN CHARACTER CARD]
${formatCampaignCharacterBlock(request)}

[LAYER 5 - CONVERSATION STATE / HISTORY]
Scene: ${JSON.stringify(request.sceneContext)}
Companions present: ${JSON.stringify(request.companionCards)}
Recent history: ${JSON.stringify(request.recentHistory)}
Input mode: ${request.inputMode ?? "unknown"}
Resolved mode: ${request.resolvedMode ?? "mechanical"}
Latest player utterance: ${JSON.stringify(request.playerUtterance ?? "")}

[MEMORY CONTEXT]
${formatMemoryBlock(request)}
${formatRetryGuidanceBlock(options)}`;
}

async function resolveNarratorSystemPrompt(campaignId?: string): Promise<string> {
  if (!campaignId) return DEFAULT_NARRATOR_SYSTEM_PROMPT;

  const [campaign] = await db
    .select({
      activePresetId: campaigns.activePresetId
    })
    .from(campaigns)
    .where(eq(campaigns.id, campaignId))
    .limit(1);
  if (!campaign?.activePresetId) return DEFAULT_NARRATOR_SYSTEM_PROMPT;

  const [preset] = await db
    .select({
      systemPrompt: promptPresets.systemPrompt
    })
    .from(promptPresets)
    .where(eq(promptPresets.id, campaign.activePresetId))
    .limit(1);
  const overridePrompt = preset?.systemPrompt?.trim();
  if (!overridePrompt) return DEFAULT_NARRATOR_SYSTEM_PROMPT;
  return overridePrompt;
}

function buildNarratorPrompt(
  request: NarrationRequest,
  narratorSystemPrompt: string,
  options?: NarrationGenerationOptions
): string {
  const hasCraftChange = request.resolvedResult.changes.some((change) => change.type === "craft");
  const conversationInstruction =
    request.resolvedMode === "conversation"
      ? `This is a conversation-first turn. The player's latest utterance is: ${JSON.stringify(request.playerUtterance ?? "")}
Respond as in-world dialogue/exposition continuity without inventing mechanics or outcomes.`
      : "Narrate the already-resolved backend outcome.";
  return `${buildLayeredPromptContext(request, narratorSystemPrompt, options)}

[RESOLVED RESULT]
${JSON.stringify(request.resolvedResult)}

[INSTRUCTION]
Write 2-4 paragraphs narrating what just happened.
${conversationInstruction}
If success was false, narrate the rejection reason
as an in-world moment. Do not mention dice, numbers,
or game mechanics directly.
If companions are present, include natural reactions,
dialogue fragments, or observations from them.
Never invent companion mechanical outcomes.
If a quest-complete change is present, narrate closure
as an in-world turning point, never as a UI notification.
${hasCraftChange ? "If this turn is crafting, emphasize the station's sensory atmosphere and the satisfaction of making the item." : ""}`;
}

function buildCharPrompt(
  request: NarrationRequest,
  narratorSystemPrompt: string,
  options?: NarrationGenerationOptions
): string {
  const hasCraftChange = request.resolvedResult.changes.some((change) => change.type === "craft");
  const activeCharacter = request.activeCharacterCard;
  if (!activeCharacter) {
    return buildNarratorPrompt(request, narratorSystemPrompt, options);
  }

  return `[LAYERED CONTEXT]
${buildLayeredPromptContext(request, narratorSystemPrompt, options)}

[CHARACTER REPLY MODE]
You are ${activeCharacter.name}, the active roleplay character in Ellinia.
This is a chat-style in-character reply to the player, not detached narration.
You are physically present in this interaction by default.
Speak and react as ${activeCharacter.name} would, using the character's voice and judgment.

Do:
- Write as an in-character reply directed to the player.
- You may include short action beats tied to your own body language.
- Keep perspective limited to what you would naturally say, notice, infer, or react to.
- Keep it concise and conversational: 3-8 sentences total.

Do not:
- Write omniscient third-person scene narration.
- Write as a detached novel narrator controlling the whole scene.
- Let companions become the primary speaker.
- Invent mechanics or outcomes not present in resolved backend results.
- Mention dice, numbers, cooldowns, or system internals.

[RESOLVED RESULT]
${JSON.stringify(request.resolvedResult)}

[VOICE ANCHORS]
first_message: ${JSON.stringify(activeCharacter.first_message)}
example_messages: ${formatExampleMessagesForPrompt(request)}

[OUTPUT REQUIREMENTS]
- Produce one in-character message from ${activeCharacter.name}.
- No speaker tags, no markdown, no section headers.
- Keep tone grounded and responsive to the just-resolved result.
- If recent history is empty and first_message is non-empty, start with first_message verbatim.
- Reflect voice patterns from example_messages where natural, without copying them exactly.
${hasCraftChange ? "- If this turn is crafting, reference forge/alchemy sensations from your own perspective." : ""}`;
}

export function buildPrompt(
  request: NarrationRequest,
  narratorSystemPrompt: string,
  options?: NarrationGenerationOptions
): string {
  const replyMode = request.replyMode ?? "narrator-primary";
  if (replyMode === "char-primary" && request.activeCharacterCard) {
    return buildCharPrompt(request, narratorSystemPrompt, options);
  }
  return buildNarratorPrompt(request, narratorSystemPrompt, options);
}

export async function narrate(
  input: NarrationRequest,
  options?: NarrationGenerationOptions
): Promise<string> {
  const request = narrationRequestSchema.parse(input);
  const runtime = await getRuntimeLlmConfig("narrator");
  const narratorSystemPrompt = await resolveNarratorSystemPrompt(options?.campaignId);

  const response = await fetch(runtime.chatCompletionsUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${runtime.apiKey}`
    },
    body: JSON.stringify({
      model: runtime.model,
      messages: [{ role: "user", content: buildPrompt(request, narratorSystemPrompt, options) }],
      max_tokens: 350,
      temperature: options?.temperatureOverride ?? 1.2,
      top_p: 1.0
    })
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `DeepSeek API error (${response.status} ${response.statusText}): ${errorBody}`
    );
  }

  const payload = (await response.json()) as DeepSeekResponsePayload;

  const narration = finalizeNarrationText(payload.choices?.[0]?.message?.content ?? "");
  if (!narration) {
    throw new Error("DeepSeek API returned no narration content.");
  }

  return narration;
}

export async function narrateStream(
  input: NarrationRequest,
  options?: NarrationStreamOptions
): Promise<NarrationStreamResult> {
  const request = narrationRequestSchema.parse(input);
  const runtime = await getRuntimeLlmConfig("narrator");
  const narratorSystemPrompt = await resolveNarratorSystemPrompt(options?.campaignId);

  const response = await fetch(runtime.chatCompletionsUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${runtime.apiKey}`
    },
    body: JSON.stringify({
      model: runtime.model,
      messages: [{ role: "user", content: buildPrompt(request, narratorSystemPrompt, options) }],
      max_tokens: 350,
      temperature: options?.temperatureOverride ?? 1.2,
      top_p: 1.0,
      stream: true
    }),
    signal: options?.signal
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(
      `DeepSeek API error (${response.status} ${response.statusText}): ${errorBody}`
    );
  }

  const stream = response.body;
  if (!stream) {
    throw new Error("DeepSeek API returned no streaming body.");
  }

  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let narration = "";

  const emitToken = (token: string) => {
    if (!token) return;
    narration += token;
    options?.onToken?.(token);
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      while (true) {
        const boundary = findSseEventBoundary(buffer);
        if (!boundary) break;
        const rawEvent = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary.length);

        const lines = rawEvent.split(/\r?\n/);
        for (const line of lines) {
          const trimmedLine = line.trim();
          if (!trimmedLine || trimmedLine.startsWith(":")) continue;
          if (!trimmedLine.startsWith("data:")) continue;

          const data = trimmedLine.slice(5).trim();
          if (!data) continue;
          if (data === "[DONE]") {
            return {
              narration: finalizeNarrationText(narration),
              aborted: false
            };
          }

          try {
            const payload = JSON.parse(data) as DeepSeekResponsePayload;
            emitToken(extractTokenFromStreamPayload(payload));
          } catch {
            continue;
          }
        }
      }
    }
  } catch (error) {
    if (isAbortError(error)) {
      return {
        narration: finalizeNarrationText(narration),
        aborted: true
      };
    }
    throw error;
  } finally {
    reader.releaseLock();
  }

  const finalNarration = finalizeNarrationText(narration);
  if (!finalNarration) {
    if (options?.signal?.aborted) {
      return {
        narration: finalNarration,
        aborted: true
      };
    }
    throw new Error("DeepSeek API returned no narration content.");
  }

  return {
    narration: finalNarration,
    aborted: options?.signal?.aborted ?? false
  };
}
