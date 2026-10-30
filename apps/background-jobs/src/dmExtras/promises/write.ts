import type { PromiseSource } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { PROMISE_PROMPT_VERSION } from "#dmExtras/constants";

export interface PromiseRow {
  readonly organizationId: string;
  readonly ownerMemberId: string;
  readonly counterpartMemberIds: ReadonlyArray<string>;
  readonly text: string;
  readonly dueAt: Option.Option<Date>;
  readonly source: PromiseSource;
  readonly sourceKey: string;
  readonly dmMessageId: string | null;
  readonly chatMessageId: string | null;
  readonly callId: string | null;
  readonly teamId: string | null;
  readonly postId: string | null;
  readonly pairMemberAId: string | null;
  readonly pairMemberBId: string | null;
  readonly confidence: number;
  readonly probable: boolean;
  readonly taskLogId: string | null;
  readonly createdAt?: Date;
  readonly fromHistory?: boolean;
}

export const promiseLineKey = (source: PromiseSource, sourceId: string) => `${source}:${sourceId}`;

export const promiseSourceKey = (source: PromiseSource, sourceId: string, ordinal: number) =>
  `${promiseLineKey(source, sourceId)}:${ordinal}`;

export const userIdsOf = Effect.fn("dmExtras.promises.ownerUsers")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { id: { in: Array.dedupe(memberIds) } },
    select: { id: true, userId: true },
  });

  return HashMap.fromIterable(Array.map(members, ({ id, userId }) => [id, userId] as const));
});

export const writePromises = Effect.fn("dmExtras.promises.write")(function* (
  found: ReadonlyArray<PromiseRow>,
) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  if (!Array.isNonEmptyReadonlyArray(found)) return [];

  const revisions = yield* db.memberPromiseRevision.findMany({
    where: {
      kind: "revised",
      previousSourceKey: { in: Array.map(found, ({ sourceKey }) => sourceKey) },
    },
    select: { promiseId: true, previousSourceKey: true },
  });
  const standing = yield* db.memberPromise.findMany({
    where: { id: { in: Array.dedupe(Array.map(revisions, ({ promiseId }) => promiseId)) } },
    select: { id: true },
  });
  const movedAway = Array.filter(revisions, ({ promiseId }) =>
    Array.some(standing, ({ id }) => id === promiseId),
  );
  const rows = Array.filter(
    found,
    ({ sourceKey }) =>
      !Array.some(movedAway, ({ previousSourceKey }) => previousSourceKey === sourceKey),
  );

  if (!Array.isNonEmptyReadonlyArray(rows)) return [];

  const byKey = HashMap.fromIterable(Array.map(rows, (row) => [row.sourceKey, row] as const));
  const created = yield* db.$transaction(
    Effect.gen(function* () {
      const inserted = yield* db.memberPromise.createManyAndReturn({
        data: Array.map(rows, (row) => ({
          organizationId: row.organizationId,
          ownerMemberId: row.ownerMemberId,
          text: row.text,
          dueAt: Option.getOrNull(row.dueAt),
          source: row.source,
          sourceKey: row.sourceKey,
          dmMessageId: row.dmMessageId,
          chatMessageId: row.chatMessageId,
          callId: row.callId,
          teamId: row.teamId,
          postId: row.postId,
          pairMemberAId: row.pairMemberAId,
          pairMemberBId: row.pairMemberBId,
          confidence: row.confidence,
          probable: row.probable,
          extractorVersion: PROMISE_PROMPT_VERSION,
          createdAt: row.createdAt,
        })),
        skipDuplicates: true,
        select: {
          id: true,
          sourceKey: true,
          ownerMemberId: true,
          organizationId: true,
          dueAt: true,
        },
      });
      const written = Array.filterMap(inserted, (promise) =>
        Option.map(HashMap.get(byKey, promise.sourceKey), (row) => ({ promise, row })),
      );

      yield* db.memberPromiseCounterpart.createMany({
        data: Array.flatMap(written, ({ promise, row }) =>
          Array.map(row.counterpartMemberIds, (memberId) => ({ promiseId: promise.id, memberId })),
        ),
        skipDuplicates: true,
      });
      yield* db.memberPromiseEvent.createMany({
        data: Array.map(written, ({ promise, row }) => ({
          promiseId: promise.id,
          organizationId: row.organizationId,
          source: row.source,
          teamId: row.teamId,
          kind: "created" as const,
          byReintersect: true,
          toStatus: "open" as const,
          sourceKey: row.sourceKey,
          lineMessageId: row.dmMessageId ?? row.chatMessageId,
          ownerMemberId: row.ownerMemberId,
          counterpartMemberIds: [...row.counterpartMemberIds],
          text: row.text,
          dueAt: Option.getOrNull(row.dueAt),
          confidence: row.confidence,
          extractorVersion: PROMISE_PROMPT_VERSION,
          taskLogId: row.taskLogId,
          createdAt: row.createdAt,
        })),
      });

      return inserted;
    }),
  );
  const users = yield* userIdsOf(Array.map(created, ({ ownerMemberId }) => ownerMemberId));

  yield* Effect.forEach(
    created,
    ({ id, sourceKey, ownerMemberId, organizationId, dueAt }) =>
      Option.match(
        Option.all({
          userId: HashMap.get(users, ownerMemberId),
          row: HashMap.get(byKey, sourceKey),
        }),
        {
          onNone: () => Effect.void,
          onSome: ({ userId, row }) =>
            analytics
              .forSubject({ memberId: ownerMemberId, orgId: organizationId, userId })
              .capture("promise_detected", {
                promise_id: id,
                source: row.source,
                has_due: dueAt !== null,
                ...(row.fromHistory ? { from_history: true } : {}),
              }),
        },
      ),
    { discard: true },
  );

  return created;
});

export const counterpartsWithout = (ownerId: string, memberIds: ReadonlyArray<string>) =>
  pipe(
    Array.dedupe(memberIds),
    Array.filter((memberId) => memberId !== ownerId),
  );
