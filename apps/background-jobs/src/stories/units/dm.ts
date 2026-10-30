import type { DmWindow } from "./dmWindow.ts";
import type {
  DmPairMembers,
  LoadedStoryUnit,
  StoryUnitFeedCursor,
  StoryUnitPageOptions,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { dmPairOf } from "@reintersect/zero/mutations";
import { Array, Duration, Effect, HashSet, Option, Order, pipe, Record } from "effect";
import { VOICE_MEMO_TEXT_SELECT } from "#ai/voiceMemoTexts";
import { pairWhere } from "#dmExtras/load";
import { PUBLISHED_DM } from "#lib/publishedMessages";
import { gateOfDmWindow } from "#stories/access/gateOf";
import { dmArrivalPage } from "./dmArrivals.ts";
import { DM_WINDOW_MAX_SPAN, sessionizeDmMessages, sessionMessagesFrom } from "./dmWindow.ts";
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

interface StoredDmWindow {
  readonly sourceKey: string;
  readonly sourceId: string;
  readonly startedAt: Date;
  readonly lastActivityAt: Date;
}

interface DmPairAgreement {
  readonly agreedStatement: string | null;
  readonly agreedMessageId: string | null;
  readonly agreedClearedAt: Date | null;
}

export interface DmPairStart extends DmPairMembers {
  readonly from: StoryUnitFeedCursor;
}

export interface DmWindowUnitsOptions {
  readonly organizationId: string;
  readonly pairs: ReadonlyArray<DmPairStart>;
  readonly through: StoryUnitFeedCursor;
}

export interface DmWindowRebuild {
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly superseded: ReadonlyArray<string>;
}

const SPAN_MS = Duration.toMillis(DM_WINDOW_MAX_SPAN);

const STORED_LOOKBACK_MS = 2 * SPAN_MS;

const NOTHING_REBUILT: DmWindowRebuild = { units: [], superseded: [] };

const byPosition = Order.combine(
  Order.mapInput(Order.number, ({ at }: StoryUnitFeedCursor) => at),
  Order.mapInput(Order.string, ({ id }: StoryUnitFeedCursor) => id),
);

const atOrBefore = Order.lessThanOrEqualTo(byPosition);

const pairPrefix = ({ memberAId, memberBId }: DmPairMembers) =>
  dmPairUnitKeyPrefix(memberAId, memberBId);

const pairStarts = (pairs: ReadonlyArray<DmPairStart>) =>
  Array.map(Record.values(Array.groupBy(pairs, pairPrefix)), (group) => {
    const { memberAId, memberBId } = Array.headNonEmpty(group);

    return {
      ...dmPairOf(memberAId, memberBId),
      from: Array.min(
        Array.map(group, ({ from }) => from),
        byPosition,
      ),
    };
  });

const positionOf = ({ startedAt, sourceId }: StoredDmWindow) => feedCursor(startedAt, sourceId);

const fromWhere = ({ at, id }: StoryUnitFeedCursor) => ({
  OR: [{ createdAt: { gt: new Date(at) } }, { createdAt: new Date(at), id: { gte: id } }],
});

const lookbackWhere = (from: StoryUnitFeedCursor, earlier: Option.Option<StoredDmWindow>) => ({
  createdAt: {
    gt: new Date(
      Math.max(
        from.at - SPAN_MS,
        ...Option.toArray(Option.map(earlier, ({ lastActivityAt }) => lastActivityAt.getTime())),
      ),
    ),
  },
});

const throughWhere = ({ at, id }: StoryUnitFeedCursor) => [
  { OR: [{ createdAt: { lt: new Date(at) } }, { createdAt: new Date(at), id: { lte: id } }] },
  { NOT: { chatImportDirectMessage: { is: { materializedAt: { gt: new Date(at) } } } } },
];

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
  through,
}: DmWindowUnitsOptions) {
  const db = yield* PrismaService;

  const starts = pairStarts(pairs);

  if (!Array.isNonEmptyReadonlyArray(starts)) return NOTHING_REBUILT;

  const stored = yield* db.storyUnit.findMany({
    where: {
      organizationId,
      kind: "dmWindow",
      OR: Array.map(starts, ({ from, ...pair }) => ({
        sourceKey: { startsWith: pairPrefix(pair) },
        startedAt: { gt: new Date(from.at - STORED_LOOKBACK_MS), lte: new Date(through.at) },
      })),
    },
    orderBy: [{ startedAt: "desc" }, { sourceId: "desc" }],
    select: { sourceKey: true, sourceId: true, startedAt: true, lastActivityAt: true },
  });
  const rangeOf = (pair: DmPairStart) => {
    const earlier = Array.findFirst(
      stored,
      (window) =>
        window.sourceKey.startsWith(pairPrefix(pair)) && atOrBefore(positionOf(window), pair.from),
    );

    return Option.match(
      Option.filter(earlier, ({ startedAt }) => startedAt.getTime() > pair.from.at - SPAN_MS),
      {
        onSome: (anchor) => fromWhere(positionOf(anchor)),
        onNone: () => lookbackWhere(pair.from, earlier),
      },
    );
  };
  const rows = yield* db.memberChatMessage.findMany({
    where: {
      ...PUBLISHED_DM,
      kind: "message",
      fromMember: { organizationId },
      AND: [
        {
          OR: Array.map(starts, (pair) => ({
            AND: [pairWhere(pair), rangeOf(pair)],
          })),
        },
        ...throughWhere(through),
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
      OR: Array.map(starts, ({ memberAId, memberBId }) => ({ memberAId, memberBId })),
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
  const live = Array.filter(rows, ({ id }) => !HashSet.has(gone, id));
  const messagesByPair = Array.groupBy(live, ({ fromMemberId, toMemberId }) =>
    dmPairUnitKeyPrefix(fromMemberId, toMemberId),
  );

  const sessions = Array.map(starts, (pair) => ({
    pair,
    windows: sessionizeDmMessages(
      sessionMessagesFrom(
        Array.map(
          Option.getOrElse(Record.get(messagesByPair, pairPrefix(pair)), () => []),
          ({ id, fromMemberId, createdAt, content, voiceMemos }) => ({
            id,
            authorId: fromMemberId,
            atMs: createdAt.getTime(),
            text: memoMessageText({ content, memos: memoUnitTexts(voiceMemos) }),
          }),
        ),
        { atMs: pair.from.at, id: pair.from.id },
      ),
    ),
  }));

  const units = Array.flatMap(sessions, ({ pair, windows }) => {
    const state = Array.findFirst(
      states,
      ({ memberAId, memberBId }) => memberAId === pair.memberAId && memberBId === pair.memberBId,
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
  const liveIds = HashSet.fromIterable(
    Array.flatMap(sessions, ({ windows }) =>
      Array.flatMap(windows, ({ messages }) => Array.map(messages, ({ id }) => id)),
    ),
  );
  const built = HashSet.fromIterable(Array.map(units, ({ draft }) => draft.sourceKey));

  return {
    units,
    superseded: Array.filterMap(stored, ({ sourceKey, sourceId }) =>
      Option.liftPredicate(
        sourceKey,
        () => HashSet.has(liveIds, sourceId) && !HashSet.has(built, sourceKey),
      ),
    ),
  };
});

export const dmWindowUnitPage = Effect.fn("stories.units.dmWindowPage")(function* ({
  organizationId,
  after,
  limit,
}: StoryUnitPageOptions) {
  const rows = yield* dmArrivalPage({ organizationId, after, limit });
  const rebuilt = yield* Option.match(Array.last(rows), {
    onNone: () => Effect.succeed(NOTHING_REBUILT),
    onSome: (last) =>
      dmWindowUnits({
        organizationId,
        pairs: Array.map(rows, ({ id, fromMemberId, toMemberId, createdAt }) => ({
          memberAId: fromMemberId,
          memberBId: toMemberId,
          from: feedCursor(createdAt, id),
        })),
        through: feedCursor(last.arrivedAt, last.id),
      }),
  });

  return {
    ...storyUnitPageOf({
      after,
      limit,
      rows,
      units: rebuilt.units,
      cursorOf: ({ id, arrivedAt }) => feedCursor(arrivedAt, id),
    }),
    superseded: rebuilt.superseded,
  };
});
