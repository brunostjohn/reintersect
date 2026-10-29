import type { StructuringTombstoneKind } from "@reintersect/database/generatedClient";
import type { StoryEvidenceRef } from "#stories/jobs/types";
import type { StoryEvidenceRefKind } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Match } from "effect";
import { STORY_EVIDENCE_REF_KINDS } from "#stories/jobs/contract";
import { removedDecisionIds } from "#stories/removedDecisions";
import { idsOfKind } from "./refs.ts";

interface LiveIdsOptions {
  readonly kind: StoryEvidenceRefKind;
  readonly ids: Array.NonEmptyReadonlyArray<string>;
}

const TOMBSTONE_KINDS = {
  message: "chatMessage",
  conversation: "conversation",
  dmMessage: "dmMessage",
} as const satisfies Record<StructuringTombstoneKind, StoryEvidenceRefKind>;

const refKey = (kind: StoryEvidenceRefKind, id: string) => `${kind}:${id}`;

const idsOf = (rows: ReadonlyArray<{ readonly id: string }>) => Array.map(rows, ({ id }) => id);

const liveIds = Effect.fn("stories.purge.liveIds")(function* ({ kind, ids }: LiveIdsOptions) {
  const db = yield* PrismaService;

  const where = { id: { in: [...ids] } };
  const select = { id: true } as const;
  const inLiveChat = { ...where, conversation: { deletedAt: null } };

  return yield* Match.value(kind).pipe(
    Match.when("conversation", () =>
      Effect.map(db.teamMessageBoardPost.findMany({ where, select }), idsOf),
    ),
    Match.when("chatMessage", () =>
      Effect.map(db.teamMessageBoardPostComment.findMany({ where, select }), idsOf),
    ),
    Match.when("dmMessage", () =>
      Effect.map(db.memberChatMessage.findMany({ where, select }), idsOf),
    ),
    Match.when("agentChat", () =>
      Effect.map(
        db.memberAgentConversation.findMany({ where: { ...where, deletedAt: null }, select }),
        idsOf,
      ),
    ),
    Match.when("agentMessage", () =>
      Effect.map(
        Effect.all([
          db.memberAgentConversationAssistantMessage.findMany({ where: inLiveChat, select }),
          db.memberAgentConversationEvent.findMany({ where: inLiveChat, select }),
        ]),
        ([answers, events]) => [...idsOf(answers), ...idsOf(events)],
      ),
    ),
    Match.when("call", () =>
      Effect.map(db.call.findMany({ where: { ...where, recapDeletedAt: null }, select }), idsOf),
    ),
    Match.when("decision", () =>
      Effect.map(
        Effect.all([
          db.teamMessageBoardPostDecision.findMany({ where, select }),
          removedDecisionIds(ids),
        ]),
        ([decisions, removed]) => Array.filter(idsOf(decisions), (id) => !HashSet.has(removed, id)),
      ),
    ),
    Match.when("codingSession", () =>
      Effect.map(db.agentCodingSession.findMany({ where, select }), idsOf),
    ),
    Match.exhaustive,
  );
});

const tombstonedKeys = Effect.fn("stories.purge.tombstonedKeys")(function* (
  refs: ReadonlyArray<StoryEvidenceRef>,
) {
  const db = yield* PrismaService;

  const tombstones = yield* db.structuringTombstone.findMany({
    where: {
      OR: [
        { kind: "message", entityId: { in: idsOfKind(refs, "chatMessage") } },
        { kind: "conversation", entityId: { in: idsOfKind(refs, "conversation") } },
        { kind: "dmMessage", entityId: { in: idsOfKind(refs, "dmMessage") } },
      ],
    },
    select: { kind: true, entityId: true },
  });
  const retracted = yield* db.connectReplica.findMany({
    where: {
      state: "retracted",
      OR: [
        { postId: { in: idsOfKind(refs, "conversation") } },
        { commentId: { in: idsOfKind(refs, "chatMessage") } },
      ],
    },
    select: { postId: true, commentId: true },
  });

  return HashSet.fromIterable([
    ...Array.map(tombstones, ({ kind, entityId }) => refKey(TOMBSTONE_KINDS[kind], entityId)),
    ...Array.flatMap(retracted, ({ postId, commentId }) => [
      ...Array.map(Array.fromNullable(postId), (id) => refKey("conversation", id)),
      ...Array.map(Array.fromNullable(commentId), (id) => refKey("chatMessage", id)),
    ]),
  ]);
});

export const orphanedRefs = Effect.fn("stories.purge.orphanedRefs")(function* (
  refs: ReadonlyArray<StoryEvidenceRef>,
) {
  const live = yield* Effect.forEach(STORY_EVIDENCE_REF_KINDS, (kind) =>
    Array.match(idsOfKind(refs, kind), {
      onEmpty: () => Effect.succeed(Array.empty<string>()),
      onNonEmpty: (ids) =>
        Effect.map(liveIds({ kind, ids }), (found) => Array.map(found, (id) => refKey(kind, id))),
    }),
  );
  const tombstoned = yield* tombstonedKeys(refs);
  const alive = HashSet.difference(HashSet.fromIterable(Array.flatten(live)), tombstoned);

  return Array.filter(refs, ({ kind, id }) => !HashSet.has(alive, refKey(kind, id)));
});
