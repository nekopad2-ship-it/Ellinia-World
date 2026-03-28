import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPrompt } from "./narrate.js";
import type { NarrationRequest } from "@ellinia/shared";

const BASE_REQUEST: NarrationRequest = {
  resolvedResult: {
    success: true,
    rejectionReason: null,
    changes: [],
    rollDetails: null
  },
  sceneContext: {
    locationId: "henesys-town",
    activeEnemies: [],
    companionsPresent: []
  },
  recentHistory: ["Turn 1: Hello"],
  companionCards: [],
  activeCharacterCard: {
    id: "char-1",
    name: "Aria",
    personality: "Sharp-tongued",
    description: "An observant duelist.",
    scenario: "Standing by the gate.",
    backstory: "Exiled noble.",
    classId: "fighter",
    first_message: "Keep your guard up.",
    example_messages: "char: We move now."
  },
  personaProfile: {
    id: "persona-1",
    name: "Jun",
    personality: "Stoic and watchful.",
    description: "A traveler in worn leathers.",
    scenario: "Recently arrived in Henesys.",
    backstory: "Left the old world behind.",
    classId: "fighter"
  },
  replyMode: "narrator-primary",
  playerUtterance: "Let's proceed.",
  resolvedMode: "conversation",
  inputMode: "say"
};

describe("narrate prompt layering", () => {
  it("includes preset, persona, and campaign character layers for narrator replies", () => {
    const prompt = buildPrompt(BASE_REQUEST, "SYSTEM PRESET SAMPLE");

    assert.match(prompt, /\[LAYER 1 - SYSTEM PRESET\]/);
    assert.match(prompt, /SYSTEM PRESET SAMPLE/);
    assert.match(prompt, /\[LAYER 3 - ATTACHED PERSONA PROFILE\]/);
    assert.match(prompt, /Stoic and watchful/);
    assert.match(prompt, /\[LAYER 4 - CAMPAIGN CHARACTER CARD\]/);
    assert.match(prompt, /Aria/);
    assert.match(prompt, /\[RESOLVED RESULT\]/);
  });

  it("applies the same layered context for char-primary replies", () => {
    const prompt = buildPrompt(
      {
        ...BASE_REQUEST,
        replyMode: "char-primary"
      },
      "SYSTEM PRESET SAMPLE"
    );

    assert.match(prompt, /\[LAYERED CONTEXT\]/);
    assert.match(prompt, /SYSTEM PRESET SAMPLE/);
    assert.match(prompt, /ATTACHED PERSONA PROFILE/);
    assert.match(prompt, /CAMPAIGN CHARACTER CARD/);
    assert.match(prompt, /\[CHARACTER REPLY MODE\]/);
    assert.match(prompt, /Produce one in-character message from Aria/);
  });
});
