import { narrationRequestSchema, type NarrationRequest } from "@ellinia/shared";

const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL = "deepseek-chat";

export type NarrationRetryGuidance = {
  previousVariantSnippets: string[];
  attemptNumber: number;
  maxAttempts: number;
};

export type NarrationGenerationOptions = {
  temperatureOverride?: number;
  retryGuidance?: NarrationRetryGuidance;
};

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

function buildNarratorPrompt(request: NarrationRequest, options?: NarrationGenerationOptions): string {
  const hasCraftChange = request.resolvedResult.changes.some((change) => change.type === "craft");
  const activeCharacterBlock = request.activeCharacterCard
    ? `Active character: ${JSON.stringify(request.activeCharacterCard)}`
    : "Active character: null";
  const conversationInstruction =
    request.resolvedMode === "conversation"
      ? `This is a conversation-first turn. The player's latest utterance is: ${JSON.stringify(request.playerUtterance ?? "")}
Respond as in-world dialogue/exposition continuity without inventing mechanics or outcomes.`
      : "Narrate the already-resolved backend outcome.";
  return `[SYSTEM]
You are the narrator of Ellinia, a dark fantasy isekai RPG.
Write in the style of C.S. Pacat - controlled, restrained,
subtext-heavy. Power dynamics through physical detail.
Do not invent new mechanics. Narrate only what the backend
has already resolved.
Be concise. Prefer 2 paragraphs over 4 unless the moment demands more.

[CONTEXT]
Scene: ${JSON.stringify(request.sceneContext)}
Player: ${JSON.stringify(request.playerCard)}
${activeCharacterBlock}
Companions present: ${JSON.stringify(request.companionCards)}
Recent history: ${JSON.stringify(request.recentHistory)}
Input mode: ${request.inputMode ?? "unknown"}
Resolved mode: ${request.resolvedMode ?? "mechanical"}
${formatMemoryBlock(request)}
${formatRetryGuidanceBlock(options)}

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

function buildCharPrompt(request: NarrationRequest, options?: NarrationGenerationOptions): string {
  const hasCraftChange = request.resolvedResult.changes.some((change) => change.type === "craft");
  const activeCharacter = request.activeCharacterCard;
  if (!activeCharacter) {
    return buildNarratorPrompt(request);
  }

  return `[SYSTEM]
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

[ACTIVE CHARACTER PROFILE]
${JSON.stringify(activeCharacter)}

[PLAYER CARD]
${JSON.stringify(request.playerCard)}

[SCENE CONTEXT]
${JSON.stringify(request.sceneContext)}

[INPUT CONTEXT]
Input mode: ${request.inputMode ?? "unknown"}
Resolved mode: ${request.resolvedMode ?? "conversation"}
Latest player utterance: ${JSON.stringify(request.playerUtterance ?? "")}

[MEMORY CONTEXT]
${formatMemoryBlock(request)}
${formatRetryGuidanceBlock(options)}

[COMPANIONS PRESENT]
${JSON.stringify(request.companionCards)}

[RECENT HISTORY]
${JSON.stringify(request.recentHistory)}

[RESOLVED RESULT]
${JSON.stringify(request.resolvedResult)}

[OUTPUT REQUIREMENTS]
- Produce one in-character message from ${activeCharacter.name}.
- No speaker tags, no markdown, no section headers.
- Keep tone grounded and responsive to the just-resolved result.
${hasCraftChange ? "- If this turn is crafting, reference forge/alchemy sensations from your own perspective." : ""}`;
}

function buildPrompt(request: NarrationRequest, options?: NarrationGenerationOptions): string {
  const replyMode = request.replyMode ?? "narrator-primary";
  if (replyMode === "char-primary" && request.activeCharacterCard) {
    return buildCharPrompt(request, options);
  }
  return buildNarratorPrompt(request, options);
}

export async function narrate(
  input: NarrationRequest,
  options?: NarrationGenerationOptions
): Promise<string> {
  const request = narrationRequestSchema.parse(input);
  const apiKey = process.env.DEEPSEEK_API_KEY;

  if (!apiKey) {
    throw new Error("Missing DEEPSEEK_API_KEY in environment.");
  }

  const response = await fetch(DEEPSEEK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      messages: [{ role: "user", content: buildPrompt(request, options) }],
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

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };

  const narration = payload.choices?.[0]?.message?.content?.trim();
  if (!narration) {
    throw new Error("DeepSeek API returned no narration content.");
  }

  return narration;
}
