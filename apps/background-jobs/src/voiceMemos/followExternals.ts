import type { FollowedWait, WaitFollow } from "#people/followExternalWaits";
import type { MemoExternalItem } from "./externals.ts";
import { PrismaService } from "@reintersect/database";
import { VoiceMemoSummarySchema } from "@reintersect/voice";
import { Array, Effect, Option, pipe, Record, Schema } from "effect";
import { followExternalWaits } from "#people/followExternalWaits";
import { memoExternalItems, recordMemoExternals } from "./externals.ts";
import { MEMO_SPEAKER_SELECT } from "./speakers.ts";

interface WantedPerson {
  readonly personId: string;
  readonly probable: boolean;
}

interface WantedAtOptions {
  readonly items: ReadonlyArray<MemoExternalItem>;
  readonly key: (segmentSeq: number) => string;
  readonly at: string;
}

const wantedAt = ({ items, key, at }: WantedAtOptions) =>
  pipe(
    items,
    Array.filter(({ segmentSeq }) => key(segmentSeq) === at),
    Array.map(({ personId, probable }): WantedPerson => ({ personId, probable })),
    Array.dedupeWith((left, right) => left.personId === right.personId),
  );

export interface MemoWaitFollowsOptions {
  readonly memoId: string;
  readonly open: ReadonlyArray<FollowedWait>;
  readonly waits: ReadonlyArray<MemoExternalItem>;
}

export const memoWaitFollows = ({ memoId, open, waits }: MemoWaitFollowsOptions) =>
  pipe(
    open,
    Array.groupBy(({ sourceRef }) => sourceRef),
    Record.toEntries,
    Array.flatMap(([sourceRef, atLine]) => {
      const wanted = wantedAt({ items: waits, key: (seq) => `${memoId}:${seq}`, at: sourceRef });
      const wantedFor = (personId: string) =>
        Array.findFirst(wanted, (person) => person.personId === personId);
      const free = Array.filter(
        wanted,
        ({ personId }) => !Array.some(atLine, (wait) => wait.personId === personId),
      );
      const kept = Array.filterMap(atLine, (wait) =>
        Option.map(
          wantedFor(wait.personId),
          ({ probable }): WaitFollow => ({ wait, personId: Option.some(wait.personId), probable }),
        ),
      );
      const unmatched = Array.filter(atLine, ({ personId }) => Option.isNone(wantedFor(personId)));

      return [
        ...kept,
        ...Array.map(unmatched, (wait, index): WaitFollow => {
          const target = Array.get(free, index);

          return {
            wait,
            personId: Option.map(target, ({ personId }) => personId),
            probable: Option.match(target, {
              onNone: () => wait.probable,
              onSome: ({ probable }) => probable,
            }),
          };
        }),
      ];
    }),
  );

export interface MemoPromiseRow {
  readonly id: string;
  readonly personId: string;
  readonly sourceKey: string;
  readonly probable: boolean;
}

export interface MemoPromiseFollowsOptions {
  readonly memoId: string;
  readonly open: ReadonlyArray<MemoPromiseRow>;
  readonly promises: ReadonlyArray<MemoExternalItem>;
}

export const memoPromiseFollows = ({ memoId, open, promises }: MemoPromiseFollowsOptions) =>
  Array.filterMap(open, (row) => {
    const wanted = wantedAt({
      items: promises,
      key: (seq) => `memo:${memoId}:${seq}`,
      at: row.sourceKey,
    });
    const next = Option.orElse(
      Array.findFirst(wanted, ({ personId }) => personId === row.personId),
      () => Array.head(wanted),
    );

    return Option.liftPredicate(
      { id: row.id, next },
      () =>
        !Option.exists(
          next,
          ({ personId, probable }) => personId === row.personId && probable === row.probable,
        ),
    );
  });

export const followMemoExternals = Effect.fn("voiceMemos.followExternals")(function* (
  memoId: string,
) {
  const db = yield* PrismaService;

  const memo = yield* db.voiceMemo.findUnique({
    where: { id: memoId },
    select: {
      organizationId: true,
      teamId: true,
      senderMemberId: true,
      createdAt: true,
      summary: true,
      comment: { select: { postId: true } },
      speakers: { orderBy: { index: "asc" }, select: MEMO_SPEAKER_SELECT },
      segments: { orderBy: { seq: "asc" }, select: { seq: true, text: true } },
    },
  });
  const summary = pipe(
    Option.fromNullable(memo),
    Option.flatMap(({ summary: stored }) =>
      Schema.decodeUnknownOption(VoiceMemoSummarySchema)(stored),
    ),
  );

  if (memo === null || Option.isNone(summary)) return;

  const { waits, promises } = memoExternalItems({
    summary: summary.value,
    speakers: memo.speakers,
    segments: memo.segments,
  });
  const openWaits = yield* db.conversationExternalWait.findMany({
    where: { source: "memo", sourceRef: { startsWith: `${memoId}:` }, resolvedAt: null },
    orderBy: { id: "asc" },
    select: { id: true, personId: true, postId: true, sourceRef: true, probable: true },
  });
  const openPromises = yield* db.personPromise.findMany({
    where: { voiceMemoId: memoId, source: "memo", status: "open", resolvedById: null },
    select: { id: true, personId: true, sourceKey: true, probable: true },
  });
  const followed = yield* followExternalWaits(memoWaitFollows({ memoId, open: openWaits, waits }));
  const promiseFollows = memoPromiseFollows({ memoId, open: openPromises, promises });
  const updated = Array.filterMap(promiseFollows, ({ id, next }) =>
    Option.map(next, (data) => ({ id, data })),
  );
  const dropped = Array.filterMap(promiseFollows, ({ id, next }) =>
    Option.liftPredicate(id, () => Option.isNone(next)),
  );
  const filedPostId = Option.fromNullable(memo.comment?.postId);

  yield* Effect.forEach(
    updated,
    ({ id, data }) =>
      db.personPromise.updateMany({ where: { id, status: "open", resolvedById: null }, data }),
    { discard: true },
  );
  yield* db.personPromise
    .deleteMany({ where: { id: { in: dropped }, status: "open", resolvedById: null } })
    .pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(dropped)));
  yield* recordMemoExternals({
    memoId,
    organizationId: memo.organizationId,
    teamId: memo.teamId,
    postId: filedPostId,
    senderMemberId: memo.senderMemberId,
    sentAt: memo.createdAt,
    summary: summary.value,
    speakers: memo.speakers,
    segments: memo.segments,
  }).pipe(Effect.when(() => memo.teamId === null || Option.isSome(filedPostId)));
  yield* Effect.annotateCurrentSpan({
    "voice_memo.moved_external_waits": followed.moved,
    "voice_memo.withdrawn_external_waits": followed.retracted,
    "voice_memo.reflagged_external_waits": followed.reflagged,
    "voice_memo.updated_person_promises": updated.length,
    "voice_memo.withdrawn_person_promises": dropped.length,
  });
});
