import { narrationRequestSchema, type NarrationRequest } from "@ellinia/shared";

const DEEPSEEK_URL = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL = "deepseek-chat";

function buildPrompt(request: NarrationRequest): string {
  const hasCraftChange = request.resolvedResult.changes.some((change) => change.type === "craft");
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
Companions present: ${JSON.stringify(request.companionCards)}
Recent history: ${JSON.stringify(request.recentHistory)}

[RESOLVED RESULT]
${JSON.stringify(request.resolvedResult)}

[INSTRUCTION]
Write 2-4 paragraphs narrating what just happened.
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

export async function narrate(input: NarrationRequest): Promise<string> {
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
      messages: [{ role: "user", content: buildPrompt(request) }],
      max_tokens: 350,
      temperature: 1.2,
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
