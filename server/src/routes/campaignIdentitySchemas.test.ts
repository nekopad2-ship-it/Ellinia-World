import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createCampaignBodySchema,
  updateCampaignBodySchema
} from "@ellinia/shared";

describe("campaign identity schemas", () => {
  it("requires characterCardId when creating a campaign", () => {
    const parsed = createCampaignBodySchema.safeParse({
      name: "Thread One",
      characterCardId: "char-1",
      personaId: "persona-1",
      activePresetId: "preset-1"
    });
    assert.equal(parsed.success, true);

    const invalid = createCampaignBodySchema.safeParse({
      name: "Thread Two"
    });
    assert.equal(invalid.success, false);
  });

  it("supports campaign patch updates for identity fields", () => {
    const parsed = updateCampaignBodySchema.safeParse({
      characterCardId: "char-9",
      personaId: null,
      activePresetId: "preset-2",
      name: "Retitled Thread"
    });
    assert.equal(parsed.success, true);

    const aliasParsed = updateCampaignBodySchema.safeParse({
      active_preset_id: null
    });
    assert.equal(aliasParsed.success, true);
  });
});
