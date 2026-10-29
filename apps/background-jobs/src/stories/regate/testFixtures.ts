import type { StoryCitationRef, StoryGate, StorySourceKind } from "@reintersect/effect/schema";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, Match } from "effect";

const SOURCED_AT = new Date("2026-10-20T09:00:00.000Z");

interface RegateSourceFixture {
  readonly kind: Extract<StorySourceKind, "conversation" | "decision" | "agentChat" | "dmWindow">;
  readonly sourceKey: string;
  readonly entityId: string;
  readonly gate: StoryGate | null;
  readonly momentTitle?: string;
}

export interface RegateStoryFixture {
  readonly storyId: string;
  readonly audienceTeamId?: string;
  readonly whereStands?: string | null;
  readonly whereStandsSources?: ReadonlyArray<StoryCitationRef>;
  readonly sources: ReadonlyArray<RegateSourceFixture>;
  readonly citations: ReadonlyArray<readonly [string, string, string]>;
}

const entityColumns = ({ kind, entityId, momentTitle }: RegateSourceFixture) =>
  Match.value(kind).pipe(
    Match.when("conversation", () => ({ postId: entityId })),
    Match.when("decision", () => ({
      decisionId: entityId,
      momentKind: "decision" as const,
      momentTitle: momentTitle ?? null,
    })),
    Match.when("agentChat", () => ({ agentConversationId: entityId })),
    Match.when("dmWindow", () => ({ dmFirstMessageId: entityId, dmLastMessageId: entityId })),
    Match.exhaustive,
  );

export const seedRegateStory = Effect.fn("test.regate.seedStory")(function* ({
  storyId,
  audienceTeamId,
  whereStands = "Shipping Friday.",
  whereStandsSources = [],
  sources,
  citations,
}: RegateStoryFixture) {
  const db = yield* PrismaService;

  yield* db.story.create({
    data: {
      id: storyId,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: audienceTeamId === undefined ? "workspace" : "circle",
      audienceTeamId: audienceTeamId ?? null,
      createdByKind: "agent",
      title: "Launch",
      whereStands,
      whereStandsSources: [...whereStandsSources],
    },
  });
  yield* db.storyDoc.create({
    data: { storyId, secretSalt: "salt", lensVersion: 1, schemaFingerprint: "test" },
  });
  yield* db.storySource.createMany({
    data: Array.map(sources, (source) => ({
      storyId,
      organizationId: REINTERSECT_ORG_ID,
      kind: source.kind,
      sourceKey: source.sourceKey,
      ...entityColumns(source),
      ...gateColumns(source.gate),
      assignedBy: "machine" as const,
      assignedRule: "cluster" as const,
      state: "active" as const,
      occurredAt: SOURCED_AT,
      lastActivityAt: SOURCED_AT,
    })),
  });
  yield* db.storyCitation.createMany({
    data: Array.map(citations, ([blockId, refKind, refId]) => ({
      organizationId: REINTERSECT_ORG_ID,
      storyId,
      blockId,
      refKind,
      refId,
    })),
  });
});

export const sourceGateOf = (storyId: string, sourceKey: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySource.findUniqueOrThrow({
      where: { storyId_sourceKey: { storyId, sourceKey } },
      select: { gateKind: true, gateKey: true, gateTeamId: true, gateAgentConversationId: true },
    }),
  );

export const storyAudienceRow = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.findUniqueOrThrow({
      where: { id: storyId },
      select: { audienceKind: true, audienceTeamId: true, whereStands: true },
    }),
  );

export const makeCirclePrivate = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.team.update({ where: { id: teamId }, data: { visibility: "private" } }),
  );

export const makeCirclePublic = (teamId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.team.update({ where: { id: teamId }, data: { visibility: "public" } }),
  );
