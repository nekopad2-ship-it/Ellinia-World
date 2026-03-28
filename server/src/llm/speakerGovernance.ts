import type { TurnRouteResult } from "@ellinia/shared";

type ActiveCharacterSpeaker = {
  id: string;
  name: string;
} | null;

type CompanionSpeaker = {
  speakerId: string;
  npcTemplateId: string;
  name: string;
  isActive: boolean;
};

type GovernanceArgs = {
  routeResult: TurnRouteResult;
  activeCharacter: ActiveCharacterSpeaker;
  companions: CompanionSpeaker[];
  forcedCompanionSpeakerId?: string | null;
};

export type SpeakerDecision = {
  responseRole: "narrator" | "char";
  responseSpeakerId: string | null;
  reasonCodes: string[];
};

function resolveCompanionBySpeakerId(
  companions: CompanionSpeaker[],
  speakerId: string | null | undefined
): CompanionSpeaker | undefined {
  if (!speakerId) return undefined;
  return companions.find(
    (companion) =>
      companion.isActive &&
      (companion.speakerId === speakerId || companion.npcTemplateId === speakerId)
  );
}

export function chooseSpeaker(args: GovernanceArgs): SpeakerDecision {
  const reasons: string[] = [];

  const forcedCompanion = resolveCompanionBySpeakerId(
    args.companions,
    args.forcedCompanionSpeakerId
  );
  if (forcedCompanion) {
    reasons.push("forced-companion-route");
    return {
      responseRole: "char",
      responseSpeakerId: forcedCompanion.npcTemplateId,
      reasonCodes: reasons
    };
  }

  if (args.routeResult.resolvedMode === "mechanical") {
    reasons.push("mechanical-defaults-to-narrator");
    return {
      responseRole: "narrator",
      responseSpeakerId: null,
      reasonCodes: reasons
    };
  }

  const addressedCompanion = resolveCompanionBySpeakerId(
    args.companions,
    args.routeResult.addresseeHint
  );
  if (addressedCompanion) {
    reasons.push("explicit-companion-addressed");
    return {
      responseRole: "char",
      responseSpeakerId: addressedCompanion.npcTemplateId,
      reasonCodes: reasons
    };
  }

  if (args.activeCharacter) {
    reasons.push("active-character-default-conversation");
    return {
      responseRole: "char",
      responseSpeakerId: args.activeCharacter.id,
      reasonCodes: reasons
    };
  }

  reasons.push("no-active-character-fallback-narrator");
  return {
    responseRole: "narrator",
    responseSpeakerId: null,
    reasonCodes: reasons
  };
}
