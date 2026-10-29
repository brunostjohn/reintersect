import type { Prisma } from "@reintersect/database";
import type { StoryBriefEvidenceKind, StoryBriefEvidenceRef, StoryBriefSource } from "./types.ts";
import { STORY_UNGATED_KEY, type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import { Match, Option, Schema } from "effect";

export const CITABLE_SOURCE_KINDS = [
  "conversation",
  "decision",
  "call",
  "agentChat",
] as const satisfies ReadonlyArray<StoryBriefEvidenceKind>;

const MOMENT_LABELS = { decision: "Decision", agreed: "Agreed", call: "Call" } as const;

export const BRIEF_SOURCE_SELECT = {
  kind: true,
  postId: true,
  decisionId: true,
  callId: true,
  agentConversationId: true,
  gateKey: true,
  momentKind: true,
  momentTitle: true,
  lastActivityAt: true,
} satisfies Prisma.StorySourceSelect;

type BriefSourceRow = Prisma.StorySourceGetPayload<{ select: typeof BRIEF_SOURCE_SELECT }>;

const refTo = (kind: StoryBriefEvidenceKind, id: string | null) =>
  Option.map(Option.fromNullable(id), (target): StoryBriefEvidenceRef => ({ kind, id: target }));

const sourceRef = (row: BriefSourceRow) =>
  Match.value(row.kind).pipe(
    Match.when("conversation", () => refTo("conversation", row.postId)),
    Match.when("decision", () => refTo("decision", row.decisionId)),
    Match.when("call", () => refTo("call", row.callId)),
    Match.when("agentChat", () => refTo("agentChat", row.agentConversationId)),
    Match.orElse(() => Option.none<StoryBriefEvidenceRef>()),
  );

const sourceGate = (gateKey: string) =>
  gateKey === STORY_UNGATED_KEY
    ? Option.some(Option.none<StoryGate>())
    : Option.map(Schema.decodeUnknownOption(StoryGateSchema)(gateKey), Option.some);

export const briefSourceOf = (row: BriefSourceRow) =>
  Option.map(
    Option.all({ ref: sourceRef(row), gate: sourceGate(row.gateKey) }),
    ({ ref, gate }): StoryBriefSource => ({
      ref,
      gate,
      at: row.lastActivityAt,
      moment: Option.map(
        Option.all({
          kind: Option.fromNullable(row.momentKind),
          title: Option.fromNullable(row.momentTitle),
        }),
        ({ kind, title }) => `${MOMENT_LABELS[kind]}: ${title}`,
      ),
    }),
  );
