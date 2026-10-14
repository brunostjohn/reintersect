import type { PromiseSource } from "@reintersect/chat-structuring/contract";
import type { PromiseCheckAnswer } from "./checkPrompt.ts";
import type { PromiseCheckRecord, PromiseCheckVerdictName } from "./checkRecord.ts";
import type { CheckedPromiseRow, PromiseCheckScope } from "./checkScope.ts";
import type { PromiseCheckVerdict } from "./checkVerdict.ts";
import type { StoredPromise } from "./open.ts";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Match, Option } from "effect";
import { PROMISE_CHECK_PROMPT_VERSION } from "#dmExtras/constants";
import { applyPromiseChanges, withdrawPromise } from "./changes.ts";
import { promiseOwnerSubject, recordPromiseCheck } from "./checkRecord.ts";
import { clearPromiseNotices } from "./notices.ts";
import { lineKeyOf } from "./open.ts";
import { promiseLineKey } from "./write.ts";

const ALIAS = "P1";

const storedOf = (promise: CheckedPromiseRow): StoredPromise => ({
  id: promise.id,
  organizationId: promise.organizationId,
  source: promise.source,
  teamId: promise.teamId,
  ownerMemberId: promise.ownerMemberId,
  counterpartMemberIds: Array.map(promise.counterparts, ({ memberId }) => memberId),
});

const verdictNameOf = (verdict: PromiseCheckAnswer["verdict"]): PromiseCheckVerdictName =>
  verdict === "not_a_promise" ? "notPromise" : verdict;

interface CitedLine {
  readonly source: PromiseSource;
  readonly messageId: string;
  readonly authorId: string;
}

const citedLine = (
  { input, lineSource }: PromiseCheckScope,
  messageId: Option.Option<string>,
): Option.Option<CitedLine> =>
  Option.map(
    Option.flatMap(messageId, (id) =>
      Array.findFirst(input.messages, (message) => message.id === id),
    ),
    (message) => ({
      source:
        Date.parse(message.createdAt) > Date.parse(input.promise.saidAt)
          ? lineSource
          : input.source,
      messageId: message.id,
      authorId: message.authorId,
    }),
  );

const evidenceOf = (
  cited: Option.Option<CitedLine>,
): Pick<PromiseCheckRecord, "evidenceKey" | "evidenceMessageId" | "evidenceByMemberId"> =>
  Option.match(cited, {
    onNone: () => ({ evidenceKey: null, evidenceMessageId: null, evidenceByMemberId: null }),
    onSome: ({ source, messageId, authorId }) => ({
      evidenceKey: promiseLineKey(source, messageId),
      evidenceMessageId: messageId,
      evidenceByMemberId: authorId,
    }),
  });

interface MovePromiseOptions {
  readonly promise: StoredPromise;
  readonly scope: PromiseCheckScope;
  readonly moved: Extract<PromiseCheckVerdict, { readonly _tag: "Moved" }>;
  readonly taskLogId: string | null;
}

const movePromise = Effect.fn("dmExtras.promises.check.move")(function* ({
  promise,
  scope,
  moved,
  taskLogId,
}: MovePromiseOptions) {
  const db = yield* PrismaService;

  const lineKey = promiseLineKey(scope.lineSource, moved.messageId);
  const nearby = yield* db.memberPromise.findMany({
    where: { sourceKey: { startsWith: `${lineKey}:` }, id: { not: promise.id } },
    select: { sourceKey: true, status: true, ownerMemberId: true },
  });
  const onLine = Array.filter(nearby, ({ sourceKey }) => lineKeyOf(sourceKey) === lineKey);
  const change = {
    alias: ALIAS,
    messageId: moved.messageId,
    authorId: moved.authorId,
    confidence: moved.confidence,
  };
  const restated = Array.some(
    onLine,
    (other) => other.status === "open" && other.ownerMemberId === promise.ownerMemberId,
  );

  if (restated) {
    const superseded = yield* withdrawPromise({
      promise,
      withdrawal: change,
      changeKey: `superseded:${lineKey}`,
      taskLogId,
    });

    yield* clearPromiseNotices(Option.toArray(superseded));

    return Option.isSome(superseded);
  }

  const taken = Array.map(onLine, ({ sourceKey }) => sourceKey);
  const ordinal = Option.getOrElse(
    Array.findFirst(
      Array.range(0, onLine.length),
      (candidate) => !Array.contains(taken, `${lineKey}:${candidate}`),
    ),
    () => onLine.length,
  );
  const { revised } = yield* applyPromiseChanges({
    source: scope.lineSource,
    stored: HashMap.make([ALIAS, promise]),
    settlement: {
      revisions: [{ ...change, text: moved.text, dueAt: moved.dueAt, ordinal }],
      withdrawals: [],
      releases: [],
    },
    postOf: scope.postOf,
    taskLogId,
  });

  return revised === 1;
});

interface ClosePromiseOptions {
  readonly promise: CheckedPromiseRow;
  readonly status: "done" | "dropped";
  readonly cited: Option.Option<CitedLine>;
  readonly closedKind: "joke" | "conditional" | "noise" | null;
  readonly record: PromiseCheckRecord;
}

const closeAsReintersect = Effect.fn("dmExtras.promises.check.close")(function* ({
  promise,
  status,
  cited,
  closedKind,
  record,
}: ClosePromiseOptions) {
  const db = yield* PrismaService;

  const closedEvidenceSource = Option.getOrNull(Option.map(cited, ({ source }) => source));
  const closedEvidenceMessageId = Option.getOrNull(Option.map(cited, ({ messageId }) => messageId));
  const closed = yield* db.$transaction(
    Effect.gen(function* () {
      const updated = yield* db.memberPromise.updateMany({
        where: { id: promise.id, status: "open" },
        data: {
          status,
          statusChangedAt: new Date(record.nowMs),
          statusChangedById: CIRCLE_AGENT_ACTOR_ID,
          closedEvidenceSource,
          closedEvidenceMessageId,
          closedKind,
        },
      });

      if (updated.count === 0) return false;

      const checkRunId = yield* recordPromiseCheck(record);

      yield* db.memberPromiseEvent.create({
        data: {
          promiseId: promise.id,
          organizationId: promise.organizationId,
          source: promise.source,
          teamId: promise.teamId,
          kind: status,
          actorId: CIRCLE_AGENT_ACTOR_ID,
          byReintersect: true,
          via: "recheck",
          fromStatus: "open",
          toStatus: status,
          sourceKey: promise.sourceKey,
          lineMessageId: promise.dmMessageId ?? promise.chatMessageId,
          ownerMemberId: promise.ownerMemberId,
          counterpartMemberIds: Array.map(promise.counterparts, ({ memberId }) => memberId),
          confidence: record.confidence,
          extractorVersion: PROMISE_CHECK_PROMPT_VERSION,
          taskLogId: record.subject.taskLogId,
          checkRunId,
          closedEvidenceSource,
          closedEvidenceMessageId,
          closedKind,
        },
      });

      return true;
    }),
  );

  yield* clearPromiseNotices([storedOf(promise)]).pipe(Effect.when(() => closed));

  return closed;
});

export interface ApplyPromiseCheckOptions {
  readonly promise: CheckedPromiseRow;
  readonly scope: PromiseCheckScope;
  readonly verdict: PromiseCheckVerdict;
  readonly answer: Option.Option<PromiseCheckAnswer>;
  readonly checkKey: string;
  readonly taskLogId: string | null;
  readonly nowMs: number;
}

export const applyPromiseCheck = Effect.fn("dmExtras.promises.check.apply")(function* ({
  promise,
  scope,
  verdict,
  answer,
  checkKey,
  taskLogId,
  nowMs,
}: ApplyPromiseCheckOptions) {
  const stored = storedOf(promise);
  const read = {
    promiseId: promise.id,
    checkKey,
    modelVerdict: Option.getOrNull(Option.map(answer, ({ verdict: said }) => verdictNameOf(said))),
    confidence: Option.getOrNull(Option.map(answer, ({ confidence }) => confidence)),
    readThroughAt: scope.readThroughAt,
    messageCount: scope.input.messages.length,
    subject: {
      organizationId: promise.organizationId,
      source: promise.source,
      teamId: promise.teamId,
      lineMessageId: scope.input.promise.messageId,
      taskLogId,
    },
    nowMs,
  };

  return yield* Match.value(verdict).pipe(
    Match.tag("Stands", () =>
      recordPromiseCheck({
        ...read,
        ...evidenceOf(
          citedLine(
            scope,
            Option.flatMap(answer, ({ evidenceMessageId }) =>
              Option.fromNullable(evidenceMessageId),
            ),
          ),
        ),
        verdict: "stands",
        kind: Option.getOrNull(Option.flatMap(answer, ({ kind }) => Option.fromNullable(kind))),
      }).pipe(Effect.as(false)),
    ),
    Match.tag("Moved", (moved) =>
      Effect.gen(function* () {
        const applied = yield* movePromise({ promise: stored, scope, moved, taskLogId });

        yield* recordPromiseCheck({
          ...read,
          ...evidenceOf(citedLine(scope, Option.some(moved.messageId))),
          verdict: applied ? "moved" : "stands",
          kind: null,
        });

        return applied;
      }),
    ),
    Match.tag("Closed", (closed) =>
      Effect.gen(function* () {
        const change = {
          alias: ALIAS,
          messageId: closed.messageId,
          authorId: closed.authorId,
          confidence: closed.confidence,
        };
        const counts = yield* applyPromiseChanges({
          source: scope.lineSource,
          stored: HashMap.make([ALIAS, stored]),
          settlement: {
            revisions: [],
            withdrawals: closed.by === "owner" ? [change] : [],
            releases: closed.by === "owner" ? [] : [change],
          },
          postOf: scope.postOf,
          taskLogId,
        });
        const applied = counts.withdrawn + counts.released === 1;

        yield* recordPromiseCheck({
          ...read,
          ...evidenceOf(citedLine(scope, Option.some(closed.messageId))),
          verdict: applied ? "closed" : "stands",
          kind: null,
        });

        return applied;
      }),
    ),
    Match.tag("Done", (done) =>
      Effect.gen(function* () {
        const cited = citedLine(scope, Option.some(done.messageId));
        const closed = yield* closeAsReintersect({
          promise,
          status: "done",
          cited,
          closedKind: null,
          record: { ...read, ...evidenceOf(cited), verdict: "done", kind: null },
        });

        if (!closed) return false;

        const subject = yield* promiseOwnerSubject(promise);

        yield* Effect.transposeMapOption(subject, (owner) =>
          owner.capture("promise_done", {
            promise_id: promise.id,
            source: promise.source,
            via: "recheck",
          }),
        );

        return true;
      }),
    ),
    Match.tag("NotPromise", (dropped) => {
      const cited = citedLine(scope, dropped.messageId);

      return closeAsReintersect({
        promise,
        status: "dropped",
        cited,
        closedKind: dropped.kind,
        record: { ...read, ...evidenceOf(cited), verdict: "notPromise", kind: dropped.kind },
      });
    }),
    Match.exhaustive,
  );
});
