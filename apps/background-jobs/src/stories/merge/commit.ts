import type { CommitMergeOptions, MergeBlockReason, MergeStanding } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { STORY_UNGATED_KEY, type StoryGate } from "@reintersect/effect/schema";
import { gateColumns } from "@reintersect/zero/helpers";
import { Array, Effect, HashSet, Option, pipe, Schema } from "effect";
import { foldIntoProfiles } from "#stories/assign/profiles";
import { MergeCommit } from "./types.ts";

const COPIED_SOURCE_SELECT = {
  kind: true,
  sourceKey: true,
  postId: true,
  callId: true,
  decisionId: true,
  agentConversationId: true,
  codingSessionId: true,
  dmMemberAId: true,
  dmMemberBId: true,
  dmFirstMessageId: true,
  dmLastMessageId: true,
  gateKind: true,
  gateKey: true,
  gateTeamId: true,
  gateAgentConversationId: true,
  gatePairAId: true,
  gatePairBId: true,
  gateMemberId: true,
  assignedBy: true,
  assignedRule: true,
  assignedByMemberId: true,
  score: true,
  occurredAt: true,
  lastActivityAt: true,
  momentKind: true,
  momentTitle: true,
  evidenceAt: true,
} satisfies Prisma.StorySourceSelect;

const MovedProfileSchema = Schema.Array(
  Schema.Struct({ centroid: Schema.Array(Schema.Number), unitCount: Schema.Number }),
);

export const mergedSteerId = (steerId: string, intoStoryId: string) => `${steerId}:${intoStoryId}`;

export const mergeBlock = (
  standing: Option.Option<MergeStanding>,
  acceptedTargets: ReadonlyArray<string>,
) =>
  Option.match(standing, {
    onNone: () => Option.some<MergeBlockReason>("missing"),
    onSome: ({ mergedIntoStoryId }) =>
      pipe(
        Option.fromNullable(mergedIntoStoryId),
        Option.filter((mergedInto) => !Array.contains(acceptedTargets, mergedInto)),
        Option.as<MergeBlockReason>("alreadyMerged"),
      ),
  });

const copiedGateKey = (gateKey: string, gate: StoryGate | null) =>
  gateKey === STORY_UNGATED_KEY ? (gate ?? STORY_UNGATED_KEY) : gateKey;

interface MoveThemeProfileOptions {
  readonly storyId: string;
  readonly intoStoryId: string;
}

const moveThemeProfile = Effect.fn("stories.merge.moveProfile")(function* ({
  storyId,
  intoStoryId,
}: MoveThemeProfileOptions) {
  const db = yield* PrismaService;

  yield* db.$transaction(
    Effect.gen(function* () {
      const removed = yield* db.$queryRaw(Prisma.sql`
        DELETE FROM "StoryThemeProfile" WHERE "storyId" = ${storyId}
        RETURNING "centroid", "unitCount"
      `);
      const moved = yield* Schema.decodeUnknown(MovedProfileSchema)(removed).pipe(Effect.orDie);

      yield* foldIntoProfiles(
        Array.map(moved, ({ centroid, unitCount }) => ({
          storyId: intoStoryId,
          vector: centroid,
          weight: unitCount,
        })),
      );
    }),
  );
});

export const commitMerge = Effect.fn("stories.merge.commit")(function* ({
  organizationId,
  storyId,
  chain,
  gate,
}: CommitMergeOptions) {
  const db = yield* PrismaService;

  const intoStoryId = Array.lastNonEmpty(chain);
  const claimed = yield* db.story.updateMany({
    where: {
      id: storyId,
      organizationId,
      OR: [{ mergedIntoStoryId: null }, { mergedIntoStoryId: { in: [...chain] } }],
    },
    data: { mergedIntoStoryId: intoStoryId },
  });

  if (claimed.count === 0) {
    const standing = yield* db.story.findFirst({
      where: { id: storyId, organizationId },
      select: { mergedIntoStoryId: true },
    });

    return MergeCommit.Blocked({
      reason: Option.getOrElse(
        mergeBlock(Option.fromNullable(standing), chain),
        (): MergeBlockReason => "alreadyMerged",
      ),
    });
  }

  const sources = yield* db.storySource.findMany({
    where: { storyId, state: "active" },
    select: COPIED_SOURCE_SELECT,
  });
  const held = yield* db.storySource.findMany({
    where: {
      storyId: intoStoryId,
      sourceKey: { in: Array.map(sources, ({ sourceKey }) => sourceKey) },
    },
    select: { sourceKey: true },
  });
  const steers = yield* db.storySteer.findMany({
    where: { storyId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  const heldKeys = HashSet.fromIterable(Array.map(held, ({ sourceKey }) => sourceKey));
  const fresh = Array.filter(sources, ({ sourceKey }) => !HashSet.has(heldKeys, sourceKey));

  const copiedSources = yield* db.storySource.createMany({
    data: Array.map(fresh, (source) => ({
      ...source,
      ...(source.gateKind === "story" ? gateColumns(gate) : {}),
      storyId: intoStoryId,
      organizationId,
      state: "active" as const,
    })),
    skipDuplicates: true,
  });
  const copiedSteers = yield* db.storySteer.createMany({
    data: Array.map(steers, (steer) => ({
      id: mergedSteerId(steer.id, intoStoryId),
      organizationId: steer.organizationId,
      storyId: intoStoryId,
      kind: steer.kind,
      memberId: steer.memberId,
      gateKey: copiedGateKey(steer.gateKey, gate),
      blockId: steer.blockId,
      region: steer.region,
      anchor: steer.anchor ?? Prisma.DbNull,
      instruction: steer.instruction,
      beforeText: steer.beforeText,
      afterText: steer.afterText,
      runId: steer.runId,
      relatedStoryId: steer.relatedStoryId,
      sourceRef: steer.sourceRef,
      outcome: steer.outcome,
      createdAt: steer.createdAt,
    })),
    skipDuplicates: true,
  });

  yield* moveThemeProfile({ storyId, intoStoryId });

  return MergeCommit.Committed({ sources: copiedSources.count, steers: copiedSteers.count });
});
