import { and, desc, eq, inArray } from "drizzle-orm";
import type {
  AssistantChatMessageRole,
  ChatMessageMetadata,
  WriterVariant,
  WriterVariantGroup
} from "@ellinia/shared";
import { db } from "../db/client.js";
import { chatMessages } from "../db/schema.js";
import { parseMetadata, stringifyMetadata } from "./chatMetadata.js";

const assistantRoles: AssistantChatMessageRole[] = [
  "char",
  "narrator",
  "great-sage",
  "system"
];

export function normalizeText(content: string): string {
  return content
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildVariantSnippet(content: string, maxWords = 24): string {
  const words = content.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(" ");
  return `${words.slice(0, maxWords).join(" ")}...`;
}

function tokenSet(content: string): Set<string> {
  const normalized = normalizeText(content);
  if (!normalized) return new Set();
  return new Set(normalized.split(" ").filter((token) => token.length > 1));
}

function intersectionSize(a: Set<string>, b: Set<string>): number {
  let count = 0;
  for (const token of a) {
    if (b.has(token)) count += 1;
  }
  return count;
}

export function isNearDuplicate(candidate: string, existing: string): boolean {
  const normalizedCandidate = normalizeText(candidate);
  const normalizedExisting = normalizeText(existing);
  if (!normalizedCandidate || !normalizedExisting) return false;
  if (normalizedCandidate === normalizedExisting) return true;

  const longer = normalizedCandidate.length >= normalizedExisting.length
    ? normalizedCandidate
    : normalizedExisting;
  const shorter = longer === normalizedCandidate ? normalizedExisting : normalizedCandidate;
  const containmentRatio = shorter.length / longer.length;
  if (containmentRatio >= 0.85 && longer.includes(shorter)) {
    return true;
  }

  const candidateTokens = tokenSet(candidate);
  const existingTokens = tokenSet(existing);
  if (candidateTokens.size === 0 || existingTokens.size === 0) return false;

  const overlap = intersectionSize(candidateTokens, existingTokens);
  const overlapByShorter = overlap / Math.min(candidateTokens.size, existingTokens.size);
  const jaccard =
    overlap / (candidateTokens.size + existingTokens.size - overlap);

  return overlapByShorter >= 0.9 || (overlapByShorter >= 0.75 && jaccard >= 0.55);
}

function ensureMetadata(metadata: ChatMessageMetadata | null): ChatMessageMetadata {
  return metadata ?? { source: "writer-control" };
}

export function isAssistantRole(role: string): role is AssistantChatMessageRole {
  return assistantRoles.includes(role as AssistantChatMessageRole);
}

export function buildWriterVariant(args: {
  id: string;
  role: AssistantChatMessageRole;
  speakerId: string | null;
  content: string;
  createdAt: string;
  source: WriterVariant["source"];
}): WriterVariant {
  return {
    id: args.id,
    role: args.role,
    speakerId: args.speakerId,
    content: args.content,
    createdAt: args.createdAt,
    source: args.source
  };
}

function appendVariantIfMissing(
  variants: WriterVariant[],
  variant: WriterVariant
): WriterVariant[] {
  if (variants.some((entry) => entry.id === variant.id)) return variants;
  return [...variants, variant];
}

export function upsertWriterVariantGroup(args: {
  metadata: ChatMessageMetadata | null;
  parentUserMessageId: string;
  responseMessage: {
    id: string;
    role: AssistantChatMessageRole;
    speakerId: string | null;
    content: string;
    createdAt: string;
  };
  nextVariant: WriterVariant;
}): {
  metadata: ChatMessageMetadata;
  variantGroup: WriterVariantGroup;
  selectedVariant: WriterVariant;
  selectedVariantIndex: number;
  variantCount: number;
} {
  const metadata = ensureMetadata(args.metadata);
  const existingGroup = metadata.writerVariantGroup;

  let variants = existingGroup?.variants ?? [];
  variants = appendVariantIfMissing(
    variants,
    buildWriterVariant({
      id: args.responseMessage.id,
      role: args.responseMessage.role,
      speakerId: args.responseMessage.speakerId,
      content: args.responseMessage.content,
      createdAt: args.responseMessage.createdAt,
      source: "original"
    })
  );
  variants = appendVariantIfMissing(variants, args.nextVariant);

  const variantGroup: WriterVariantGroup = {
    parentUserMessageId: args.parentUserMessageId,
    selectedVariantId: args.nextVariant.id,
    variants,
    archivedVariants: existingGroup?.archivedVariants,
    finalizedAt: null
  };

  return {
    metadata: {
      ...metadata,
      writerVariantGroup: variantGroup
    },
    variantGroup,
    selectedVariant: args.nextVariant,
    selectedVariantIndex: variantGroup.variants.length - 1,
    variantCount: variantGroup.variants.length
  };
}

export function selectWriterVariant(args: {
  metadata: ChatMessageMetadata | null;
  variantId: string;
}): {
  metadata: ChatMessageMetadata;
  variantGroup: WriterVariantGroup;
  selectedVariant: WriterVariant;
  selectedVariantIndex: number;
  variantCount: number;
} | null {
  const metadata = ensureMetadata(args.metadata);
  const variantGroup = metadata.writerVariantGroup;
  if (!variantGroup) return null;

  const selectedVariantIndex = variantGroup.variants.findIndex(
    (variant) => variant.id === args.variantId
  );
  if (selectedVariantIndex < 0) return null;

  const selectedVariant = variantGroup.variants[selectedVariantIndex];
  const nextVariantGroup: WriterVariantGroup = {
    ...variantGroup,
    selectedVariantId: selectedVariant.id
  };

  return {
    metadata: {
      ...metadata,
      writerVariantGroup: nextVariantGroup
    },
    variantGroup: nextVariantGroup,
    selectedVariant,
    selectedVariantIndex,
    variantCount: nextVariantGroup.variants.length
  };
}

export function collapseWriterVariantGroup(metadataInput: ChatMessageMetadata | null): {
  metadata: ChatMessageMetadata;
  selectedVariant: WriterVariant | null;
  changed: boolean;
} {
  const metadata = ensureMetadata(metadataInput);
  const variantGroup = metadata.writerVariantGroup;
  if (!variantGroup || variantGroup.variants.length <= 1) {
    return {
      metadata,
      selectedVariant: variantGroup?.variants[0] ?? null,
      changed: false
    };
  }

  const selectedVariant =
    variantGroup.variants.find((variant) => variant.id === variantGroup.selectedVariantId) ??
    variantGroup.variants[variantGroup.variants.length - 1];

  const archivedVariants = [
    ...(variantGroup.archivedVariants ?? []),
    ...variantGroup.variants.filter((variant) => variant.id !== selectedVariant.id)
  ];

  const collapsedGroup: WriterVariantGroup = {
    ...variantGroup,
    selectedVariantId: selectedVariant.id,
    variants: [selectedVariant],
    archivedVariants: archivedVariants.length > 0 ? archivedVariants : undefined,
    finalizedAt: new Date().toISOString()
  };

  return {
    metadata: {
      ...metadata,
      writerVariantGroup: collapsedGroup
    },
    selectedVariant,
    changed: true
  };
}

export async function finalizeLatestWriterVariantGroup(campaignId: string): Promise<void> {
  const [latestAssistantMessage] = await db
    .select({
      id: chatMessages.id,
      role: chatMessages.role,
      speakerId: chatMessages.speakerId,
      content: chatMessages.content,
      metadataJson: chatMessages.metadataJson
    })
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.campaignId, campaignId),
        inArray(chatMessages.role, assistantRoles)
      )
    )
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(1);

  if (!latestAssistantMessage || !isAssistantRole(latestAssistantMessage.role)) return;

  const parsedMetadata = parseMetadata(latestAssistantMessage.metadataJson);
  const collapsed = collapseWriterVariantGroup(parsedMetadata);
  if (!collapsed.changed || !collapsed.selectedVariant) return;

  await db
    .update(chatMessages)
    .set({
      role: collapsed.selectedVariant.role,
      speakerId: collapsed.selectedVariant.speakerId,
      content: collapsed.selectedVariant.content,
      metadataJson: stringifyMetadata(collapsed.metadata)
    })
    .where(eq(chatMessages.id, latestAssistantMessage.id));
}
