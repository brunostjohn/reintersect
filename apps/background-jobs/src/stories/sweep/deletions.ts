import type { StructuringTombstoneKind } from "@reintersect/database/generatedClient";
import type { StoryEvidenceRef } from "#stories/jobs/types";
import type {
  LoadedStoryUnit,
  StoryUnitFeedCursor,
  StoryUnitPageOptions,
} from "#stories/units/types";
import type {
  DropConversationUnitsOptions,
  DropDmWindowsOptions,
  TombstonePageOptions,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Match, Option } from "effect";
import { whenAny } from "#stories/assign/rows";
import { StoryScheduling } from "#stories/scheduling";
import { agentChatUnits } from "#stories/units/agentChat";
import { dmWindowUnits } from "#stories/units/dm";
import { feedCursor, storyUnitPageOf } from "#stories/units/draft";
import { conversationUnitKey } from "#stories/units/types";
import { horizonCursor } from "./cursors.ts";
import { dmPairOfRoom } from "./pairs.ts";

const evidenceKindOf = (kind: StructuringTombstoneKind) =>
  Match.value(kind).pipe(
    Match.when("message", () => "chatMessage" as const),
    Match.when("conversation", () => "conversation" as const),
    Match.when("dmMessage", () => "dmMessage" as const),
    Match.exhaustive,
  );

const deletedAfter = (after: Option.Option<StoryUnitFeedCursor>) =>
  Option.match(after, {
    onNone: () => ({}),
    onSome: ({ at, id }) => ({
      OR: [{ deletedAt: { gt: new Date(at) } }, { deletedAt: new Date(at), id: { gt: id } }],
    }),
  });

export const deletedAgentChatPage = Effect.fn("stories.sweep.deletedAgentChats")(function* ({
  organizationId,
  after,
  limit,
}: StoryUnitPageOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const found = yield* db.memberAgentConversation.findMany({
    where: {
      member: { organizationId },
      parentId: null,
      deletedAt: { not: null },
      ...deletedAfter(after),
    },
    orderBy: [{ deletedAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, deletedAt: true },
  });
  const rows = Array.filterMap(found, ({ id, deletedAt }) =>
    Option.map(Option.fromNullable(deletedAt), (at) => ({ id, deletedAt: at })),
  );
  const ids = Array.map(rows, ({ id }) => id);

  yield* scheduling.requestEvidencePurge({
    organizationId,
    refs: Array.map(ids, (id): StoryEvidenceRef => ({ kind: "agentChat", id })),
  });

  const units = yield* agentChatUnits({ organizationId, ids });

  return storyUnitPageOf({
    after,
    limit,
    rows,
    units,
    cursorOf: ({ id, deletedAt }) => feedCursor(deletedAt, id),
  });
});

const dropConversationUnits = Effect.fn("stories.sweep.dropConversations")(function* ({
  organizationId,
  postIds,
}: DropConversationUnitsOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(postIds)) return 0;

  const dropped = yield* db.storyUnit.deleteMany({
    where: { organizationId, sourceKey: { in: Array.map(postIds, conversationUnitKey) } },
  });

  return dropped.count;
});

const dropOrphanedDmWindows = Effect.fn("stories.sweep.dropDmWindows")(function* ({
  organizationId,
  messageIds,
  horizonMs,
}: DropDmWindowsOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const orphans = yield* whenAny(
    messageIds,
    db.storyUnit.findMany({
      where: { organizationId, kind: "dmWindow", sourceId: { in: [...messageIds] } },
      select: { sourceKey: true, roomKey: true },
    }),
  );

  if (!Array.isNonEmptyReadonlyArray(orphans)) return Array.empty<LoadedStoryUnit>();

  const keys = Array.map(orphans, ({ sourceKey }) => sourceKey);
  const changedAt = new Date(yield* Clock.currentTimeMillis);
  const held = yield* db.storySource.findMany({
    where: { organizationId, sourceKey: { in: keys }, state: "active" },
    select: { storyId: true },
  });

  yield* Effect.forEach(
    Array.dedupe(Array.map(held, ({ storyId }) => storyId)),
    (storyId) => scheduling.markStoryDirty({ storyId, urgency: "normal" }),
    { discard: true },
  );

  yield* db.storySource.updateMany({
    where: { organizationId, sourceKey: { in: keys }, state: "active" },
    data: { state: "gone", stateChangedAt: changedAt, stateChangedByMemberId: null },
  });
  yield* db.storyUnit.deleteMany({ where: { organizationId, sourceKey: { in: keys } } });

  return yield* dmWindowUnits({
    organizationId,
    pairs: Array.filterMap(orphans, ({ roomKey }) => dmPairOfRoom(roomKey)),
    after: Option.none(),
    through: horizonCursor(horizonMs),
  });
});

export const tombstonePage = Effect.fn("stories.sweep.tombstones")(function* ({
  organizationId,
  after,
  limit,
  horizonMs,
}: TombstonePageOptions) {
  const db = yield* PrismaService;
  const scheduling = yield* StoryScheduling;

  const rows = yield* db.structuringTombstone.findMany({
    where: { organizationId, ...deletedAfter(after) },
    orderBy: [{ deletedAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, kind: true, entityId: true, deletedAt: true },
  });
  const entitiesOf = (kind: StructuringTombstoneKind) =>
    Array.filterMap(rows, (row) => Option.liftPredicate(row.entityId, () => row.kind === kind));

  yield* scheduling.requestEvidencePurge({
    organizationId,
    refs: Array.map(rows, ({ kind, entityId }) => ({ kind: evidenceKindOf(kind), id: entityId })),
  });

  const dropped = yield* dropConversationUnits({
    organizationId,
    postIds: entitiesOf("conversation"),
  });
  const units = yield* dropOrphanedDmWindows({
    organizationId,
    messageIds: entitiesOf("dmMessage"),
    horizonMs,
  });

  yield* Effect.annotateCurrentSpan({
    "stories.sweep.tombstones": rows.length,
    "stories.sweep.conversation_units_dropped": dropped,
    "stories.sweep.dm_windows_rebuilt": units.length,
  });

  return storyUnitPageOf({
    after,
    limit,
    rows,
    units,
    cursorOf: ({ id, deletedAt }) => feedCursor(deletedAt, id),
  });
});
