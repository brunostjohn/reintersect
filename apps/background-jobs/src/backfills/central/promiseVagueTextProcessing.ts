import type { Prisma } from "@reintersect/database/generatedClient";
import type { StoredPromise } from "#dmExtras/promises/open";
import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Clock, Effect, Option, Record, Schema } from "effect";
import { PROMISE_STANDALONE_PROMPT_VERSION } from "#dmExtras/constants";
import { clearPromiseNotices } from "#dmExtras/promises/notices";
import { readPromiseLines } from "#dmExtras/promises/standalone";
import { workspaceFilter } from "./mediaDiscovery";

const READ_BATCH = 10;

const OPEN_PROMISE_SELECT = {
  id: true,
  organizationId: true,
  source: true,
  teamId: true,
  text: true,
  sourceKey: true,
  dmMessageId: true,
  chatMessageId: true,
  ownerMemberId: true,
  counterparts: { select: { memberId: true } },
} satisfies Prisma.MemberPromiseSelect;

class PromiseLinesUnread extends Schema.TaggedError<PromiseLinesUnread>()("PromiseLinesUnread", {
  organizationId: Schema.String,
}) {}

type OpenPromiseRow = Prisma.MemberPromiseGetPayload<{ select: typeof OPEN_PROMISE_SELECT }>;

const lineKey = (position: number) => `N${position + 1}`;

const storedOf = (promise: OpenPromiseRow): StoredPromise => ({
  id: promise.id,
  organizationId: promise.organizationId,
  source: promise.source,
  teamId: promise.teamId,
  ownerMemberId: promise.ownerMemberId,
  counterpartMemberIds: Array.map(promise.counterparts, ({ memberId }) => memberId),
});

interface ReadBatchOptions {
  readonly batch: Array.NonEmptyReadonlyArray<OpenPromiseRow>;
  readonly organizationId: string;
  readonly requestKey: string;
}

const vagueIn = ({ batch, organizationId, requestKey }: ReadBatchOptions) =>
  Effect.gen(function* () {
    const read = yield* readPromiseLines({
      lines: Array.map(batch, ({ text }, position) => ({ key: lineKey(position), text })),
      source: Array.headNonEmpty(batch).source,
      organizationId,
      requestKey,
      privacy: true,
    });
    const unclear = yield* Option.match(read, {
      onNone: () => Effect.fail(new PromiseLinesUnread({ organizationId })),
      onSome: Effect.succeed,
    });

    return Array.filter(batch, (_, position) => Array.contains(unclear, lineKey(position)));
  });

const dropAsReintersect = Effect.fn("backfills.promiseVagueText.drop")(function* (
  promise: OpenPromiseRow,
) {
  const db = yield* PrismaService;
  const nowMs = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const updated = yield* db.memberPromise.updateMany({
        where: { id: promise.id, status: "open" },
        data: {
          status: "dropped",
          statusChangedAt: new Date(nowMs),
          statusChangedById: CIRCLE_AGENT_ACTOR_ID,
        },
      });

      if (updated.count === 0) return false;

      yield* db.memberPromiseEvent.create({
        data: {
          promiseId: promise.id,
          organizationId: promise.organizationId,
          source: promise.source,
          teamId: promise.teamId,
          kind: "dropped",
          actorId: CIRCLE_AGENT_ACTOR_ID,
          byReintersect: true,
          via: "backfill",
          fromStatus: "open",
          toStatus: "dropped",
          sourceKey: promise.sourceKey,
          lineMessageId: promise.dmMessageId ?? promise.chatMessageId,
          ownerMemberId: promise.ownerMemberId,
          counterpartMemberIds: Array.map(promise.counterparts, ({ memberId }) => memberId),
          extractorVersion: PROMISE_STANDALONE_PROMPT_VERSION,
        },
      });

      return true;
    }),
  );
});

export const dropVaguePromises = Effect.fn("backfills.promiseVagueText.process")(function* (
  request: ProcessBackfillOptions,
) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan("organizationId", request.target.id);

  const workspace = yield* db.organization
    .findFirst({
      where: { AND: [{ id: request.target.id }, { id: workspaceFilter(request.scope) }] },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(workspace)) {
    return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
  }

  const organizationId = workspace.value.id;
  const open = yield* db.memberPromise.findMany({
    where: { organizationId, status: "open", createdAt: { lte: request.cutoff } },
    select: OPEN_PROMISE_SELECT,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });

  if (!Array.isNonEmptyReadonlyArray(open)) {
    return { status: "skipped", reason: "nothing_open" } as const;
  }

  const batches = Array.flatMap(
    Record.values(Array.groupBy(open, ({ source }) => source)),
    (sameSource) => Array.chunksOf(sameSource, READ_BATCH),
  );
  const vague = yield* Effect.forEach(batches, (batch, index) =>
    vagueIn({ batch, organizationId, requestKey: `${request.runId}-${request.itemId}-${index}` }),
  ).pipe(Effect.map(Array.flatten));
  const dropped = yield* Effect.filter(vague, dropAsReintersect);

  yield* clearPromiseNotices(Array.map(dropped, storedOf));

  return {
    status: "succeeded",
    metrics: { read: open.length, dropped: dropped.length },
  } as const;
});
