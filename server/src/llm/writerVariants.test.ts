import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isNearDuplicate, normalizeText } from "./writerVariants.js";

describe("writer variant duplicate detection", () => {
  it("normalizes case and punctuation consistently", () => {
    const a = normalizeText("Hello,   Adventurer!");
    const b = normalizeText("hello adventurer");
    assert.equal(a, b);
  });

  it("flags exact or punctuation-only differences as duplicate", () => {
    assert.equal(
      isNearDuplicate(
        "I keep my hand near the sword hilt. Stay close.",
        "I keep my hand near the sword hilt stay close"
      ),
      true
    );
  });

  it("flags high-overlap paraphrase as duplicate", () => {
    assert.equal(
      isNearDuplicate(
        "We should move now before the street fills up. Keep your hood low.",
        "Move now before the street fills. Keep your hood down and low."
      ),
      true
    );
  });

  it("accepts meaningfully different responses", () => {
    assert.equal(
      isNearDuplicate(
        "I can distract the guards while you slip into the guild hall.",
        "No rush. Let's sit by the fountain and decide if we trust this lead."
      ),
      false
    );
  });
});
