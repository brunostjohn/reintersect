import type { DmWindow } from "./dmWindow.ts";
import type {
  DmPairMembers,
  LoadedStoryUnit,
  StoryUnitFeedCursor,
  StoryUnitPageOptions,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { dmPairOf } from "@reintersect/zero/mutations";
import { Array, Duration, Effect, HashSet, Option, pipe, Record } from "effect";
import { VOICE_MEMO_TEXT_SELECT } from "#ai/voiceMemoTexts";
import { pairWhere } from "#dmExtras/load";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { gateOfDmWindow } from "#stories/access/gateOf";
import { DM_WINDOW_MAX_SPAN, sessionizeDmMessages } from "./dmWindow.ts";
import { feedCursor, storyUnitOf, storyUnitPageOf } from "./draft.ts";
import { dmWindowEligibility } from "./eligibility.ts";
import {
  loadUnitEntityKeys,
  loadUnitResourceKeys,
  type UnitKeys,
  unitKeysOf,
} from "./featureKeys.ts";
import { memoMessageText, memoUnitTexts } from "./memos.ts";
import { dmWindowUnitText } from "./text.ts";
import { dmPairUnitKeyPrefix, dmWindowUnitKey } from "./types.ts";

interface DmWindowAnchor {
  readonly startedAt: Date;
  readonly sourceId: string;
}

interface DmPairAgreement {
  readonly agreedStatement: string | null;
  readonly agreedMessageId: string | null;
  readonly agreedClearedAt: Date | null;
}

export interface DmWindowUnitsOptions {
  readonly organizationId: string;
  readonly pairs: ReadonlyArray<DmPairMembers>;
  readonly after: Option.Option<StoryUnitFeedCursor>;
  readonly through: StoryUnitFeedCursor;
}

const SPAN_MS = Duration.toMillis(DM_WINDOW_MAX_SPAN);

const pairPrefix = ({ memberAId, memberBId }: DmPairMembers) =>
  dmPairUnitKeyPrefix(memberAId, memberBId);

const distinctPairs = (pairs: ReadonlyArray<DmPairMembers>) =>
  pipe(
    pairs,
    Array.map(({ memberAId, memberBId }) => dmPairOf(memberAId, memberBId)),
    Array.dedupeWith((left, right) => pairPrefix(left) === pairPrefix(right)),
  );

const afterCursorWhere = (after: Option.Option<StoryUnitFeedCursor>) =>
  Option.match(after, {
    onNone: () => ({}),
    onSome: ({ at, id }) => ({
      OR: [{ createdAt: { gt: new Date(at) } }, { createdAt: new Date(at), id: { gt: id } }],
    }),
  });

const fromAnchorWhere = ({ startedAt, sourceId }: DmWindowAnchor) => ({
  OR: [{ createdAt: { gt: startedAt } }, { createdAt: startedAt, id: { gte: sourceId } }],
});

const throughCursorWhere = ({ at, id }: StoryUnitFeedCursor) => ({
  OR: [{ createdAt: { lt: new Date(at) } }, { createdAt: new Date(at), id: { lte: id } }],
});

const windowKeys = (keys: UnitKeys, window: DmWindow) =>
  Array.flatMap(window.messages, ({ id }) => unitKeysOf(keys, id));

const agreedLines = (state: Option.Option<DmPairAgreement>, window: DmWindow) =>
  pipe(
    Option.filter(
      state,
      ({ agreedMessageId, agreedClearedAt }) =>
        agreedClearedAt === null && Array.some(window.messages, ({ id }) => id === agreedMessageId),
    ),
    Option.flatMap(({ agreedStatement }) => Option.fromNullable(agreedStatement)),
    Option.toArray,
  );

export const dmWindowUnits = Effect.fn("stories.units.dmWindows")(function* ({
  organizationId,
  pairs,
  after,
  through,
}: DmWindowUnitsOptions) {
  const db = yield* PrismaService;

  const members = distinctPairs(pairs);

  if (!Array.isNonEmptyReadonlyArray(members)) return Array.empty<LoadedStoryUnit>();

  const anchors = yield* db.storyUnit.findMany({
    where: {
      organizationId,
      kind: "dmWindow",
      OR: Array.map(members, (pair) => ({ sourceKey: { startsWith: pairPrefix(pair) } })),
      ...Option.match(after, {
        onNone: () => ({}),
        onSome: ({ at }) => ({ startedAt: { gt: new Date(at - SPAN_MS) } }),
      }),
    },
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    select: { sourceKey: true, sourceId: true, startedAt: true },
  });
  const anchorOf = (pair: DmPairMembers) =>
    Array.findFirst(anchors, ({ sourceKey }) => sourceKey.startsWith(pairPrefix(pair)));
  const rows = yield* db.memberChatMessage.findMany({
    where: {
      ...PUBLISHED_DM,
      kind: "message",
      fromMember: { organizationId },
      AND: [
        {
          OR: Array.map(members, (pair) => ({
            AND: [
              pairWhere(pair),
              Option.match(anchorOf(pair), {
                onNone: () => afterCursorWhere(after),
                onSome: fromAnchorWhere,
              }),
            ],
          })),
        },
        throughCursorWhere(through),
      ],
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      content: true,
      createdAt: true,
      fromMemberId: true,
      toMemberId: true,
      voiceMemos: { select: VOICE_MEMO_TEXT_SELECT },
    },
  });
  const messageIds = Array.map(rows, ({ id }) => id);
  const tombstones = yield* db.structuringTombstone.findMany({
    where: { kind: "dmMessage", entityId: { in: messageIds } },
    select: { entityId: true },
  });
  const states = yield* db.dmPairState.findMany({
    where: {
      organizationId,
      OR: Array.map(members, ({ memberAId, memberBId }) => ({ memberAId, memberBId })),
    },
    select: {
      memberAId: true,
      memberBId: true,
      agreedStatement: true,
      agreedMessageId: true,
      agreedClearedAt: true,
    },
  });
  const entityKeys = yield* loadUnitEntityKeys({
    organizationId,
    where: { memberChatMessageId: { in: messageIds } },
    sourceOf: (row) => Option.fromNullable(row.memberChatMessageId),
  });
  const resourceKeys = yield* loadUnitResourceKeys({
    where: { organizationId, directMessageId: { in: messageIds } },
    sourceOf: (row) => Option.fromNullable(row.directMessageId),
  });

  const gone = HashSet.fromIterable(Array.map(tombstones, ({ entityId }) => entityId));
  const messagesByPair = pipe(
    rows,
    Array.filter(({ id }) => !HashSet.has(gone, id)),
    Array.groupBy(({ fromMemberId, toMemberId }) => dmPairUnitKeyPrefix(fromMemberId, toMemberId)),
  );

  return Array.flatMap(members, (pair) => {
    const state = Array.findFirst(
      states,
      ({ memberAId, memberBId }) => memberAId === pair.memberAId && memberBId === pair.memberBId,
    );
    const windows = sessionizeDmMessages(
      Array.map(
        Option.getOrElse(Record.get(messagesByPair, pairPrefix(pair)), () => []),
        ({ id, fromMemberId, createdAt, content, voiceMemos }) => ({
          id,
          authorId: fromMemberId,
          atMs: createdAt.getTime(),
          text: memoMessageText({ content, memos: memoUnitTexts(voiceMemos) }),
        }),
      ),
    );

    return Array.map(windows, (window) =>
      storyUnitOf({
        organizationId,
        kind: "dmWindow",
        sourceKey: dmWindowUnitKey({
          memberId: pair.memberAId,
          otherMemberId: pair.memberBId,
          firstMessageId: window.firstMessageId,
        }),
        sourceId: window.firstMessageId,
        gate: gateOfDmWindow(pair),
        eligibility: dmWindowEligibility(window, pair),
        text: dmWindowUnitText({
          pairLines: agreedLines(state, window),
          messages: Array.map(window.messages, ({ text }) => text),
        }),
        startedAt: new Date(window.startedAtMs),
        lastActivityAt: new Date(window.lastAtMs),
        participantIds: Array.map(window.messages, ({ authorId }) => authorId),
        entityKeys: windowKeys(entityKeys, window),
        resourceKeys: windowKeys(resourceKeys, window),
      }),
    );
  });
});

export const dmWindowUnitPage = Effect.fn("stories.units.dmWindowPage")(function* ({
  organizationId,
  after,
  limit,
}: StoryUnitPageOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.memberChatMessage.findMany({
    where: {
      ...PUBLISHED_DM,
      kind: "message",
      fromMember: { organizationId },
      ...afterCursorWhere(after),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: limit,
    select: { id: true, createdAt: true, fromMemberId: true, toMemberId: true },
  });
  const units = yield* Option.match(Array.last(rows), {
    onNone: () => Effect.succeed(Array.empty<LoadedStoryUnit>()),
    onSome: (last) =>
      dmWindowUnits({
        organizationId,
        pairs: Array.map(rows, ({ fromMemberId, toMemberId }) => ({
          memberAId: fromMemberId,
          memberBId: toMemberId,
        })),
        after,
        through: feedCursor(last.createdAt, last.id),
      }),
  });

  return storyUnitPageOf({
    after,
    limit,
    rows,
    units,
    cursorOf: ({ id, createdAt }) => feedCursor(createdAt, id),
  });
});
