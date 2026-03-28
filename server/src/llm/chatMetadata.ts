import {
  chatMessageMetadataSchema,
  type ChatMessageMetadata,
  type TurnInputMode,
  type TurnRouteResult
} from "@ellinia/shared";

export function stringifyMetadata(metadata: ChatMessageMetadata): string {
  return JSON.stringify(chatMessageMetadataSchema.parse(metadata));
}

export function parseMetadata(json: string | null | undefined): ChatMessageMetadata | null {
  if (!json) return null;
  try {
    const parsed = JSON.parse(json) as unknown;
    return chatMessageMetadataSchema.parse(parsed);
  } catch {
    return null;
  }
}

export function buildTurnMetadata(args: {
  actionType: string;
  inputMode: TurnInputMode;
  routeResult: TurnRouteResult;
  responseRole?: "narrator" | "char";
  responseSpeakerId?: string | null;
  memoryTrace?: {
    essentialsCount: number;
    triggeredLoreIds: string[];
    canonSliceIds: string[];
    rollingSummaryTurn: number | null;
  };
}): ChatMessageMetadata {
  return {
    source: "turn",
    actionType: args.actionType,
    inputMode: args.inputMode,
    route: args.routeResult,
    responseRole: args.responseRole,
    responseSpeakerId: args.responseSpeakerId ?? null,
    memoryTrace: args.memoryTrace
  };
}
