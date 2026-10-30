import type { PromiseSource } from "@reintersect/chat-structuring/contract";
import type { StoredPromise } from "./open.ts";
import type { PromiseRevision, PromiseSettlement, PromiseWithdrawal } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, HashMap, Match, Option, pipe, Record } from "effect";
import { PROMISE_PROMPT_VERSION } from "#dmExtras/constants";
import { clearPromiseNotices } from "./notices.ts";
import { promiseLineKey, promiseSourceKey, userIdsOf } from "./write.ts";

interface ChangedPromise extends StoredPromise {
  readonly dueChanged: boolean;
  readonly hasDue: boolean;
}

interface PromiseLine {
  readonly source: PromiseSource;
  readonly messageId: string;
  readonly postOf: Readonly<Record<string, string | null>>;
}

const lineFields = ({ source, messageId, postOf }: PromiseLine) =>
  Match.value(source).pipe(
    Match.when("dm", () => ({ source, dmMessageId: messageId, chatMessageId: null })),
    Match.when("circleChat", () => ({
      source,
      dmMessageId: null,
      chatMessageId: messageId,
      postId: Option.getOrNull(Option.flatMap(Record.get(postOf, messageId), Option.fromNullable)),
    })),
    Match.when("call", () => ({ source })),
    Match.exhaustive,
  );

const sameInstant = (left: Date | null, right: Date | null) => left?.getTime() === right?.getTime();

const historyOf = (promise: StoredPromise, taskLogId: string | null) => ({
  promiseId: promise.id,
  organizationId: promise.organizationId,
  source: promise.source,
  teamId: promise.teamId,
  taskLogId,
});

interface RevisePromiseOptions {
  readonly promise: StoredPromise;
  readonly revision: PromiseRevision;
  readonly line: PromiseLine;
  readonly taskLogId: string | null;
}

const revisePromise = Effect.fn("dmExtras.promises.revise")(function* ({
  promise,
  revision,
  line,
  taskLogId,
}: RevisePromiseOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  const sourceKey = promiseSourceKey(line.source, line.messageId, revision.ordinal);
  const dueAt = Option.getOrNull(revision.dueAt);

  return yield* db.$transaction(
    Effect.gen(function* () {
      const current = yield* db.memberPromise.findUnique({
        where: { id: promise.id },
        select: { status: true, sourceKey: true, text: true, dueAt: true },
      });
      const holder = yield* db.memberPromise.findUnique({
        where: { sourceKey },
        select: { id: true },
      });

      if (current === null || current.status !== "open" || holder !== null) {
        return Option.none<ChangedPromise>();
      }

      const logged = yield* db.memberPromiseRevision.createMany({
        data: [
          {
            ...historyOf(promise, taskLogId),
            kind: "revised",
            changeKey: promiseLineKey(line.source, line.messageId),
            byMemberId: revision.authorId,
            previousSourceKey: current.sourceKey,
            previousText: current.text,
            previousDueAt: current.dueAt,
            text: revision.text,
            dueAt,
            confidence: revision.confidence,
            extractorVersion: PROMISE_PROMPT_VERSION,
          },
        ],
        skipDuplicates: true,
      });

      if (logged.count === 0) return Option.none<ChangedPromise>();

      const dueChanged = !sameInstant(current.dueAt, dueAt);

      yield* db.memberPromise.update({
        where: { id: promise.id },
        data: {
          ...lineFields(line),
          ...(dueChanged ? { movedFromDueAt: current.dueAt, movedAt: new Date(now) } : {}),
          text: revision.text,
          dueAt,
          sourceKey,
          dueNotifiedAt: null,
          overdueNotifiedAt: null,
          confidence: revision.confidence,
          extractorVersion: PROMISE_PROMPT_VERSION,
        },
      });

      return Option.some<ChangedPromise>({ ...promise, dueChanged, hasDue: dueAt !== null });
    }),
  );
});

export interface WithdrawPromiseOptions {
  readonly promise: StoredPromise;
  readonly withdrawal: PromiseWithdrawal;
  readonly changeKey: string;
  readonly taskLogId: string | null;
}

export const withdrawPromise = Effect.fn("dmExtras.promises.withdraw")(function* ({
  promise,
  withdrawal,
  changeKey,
  taskLogId,
}: WithdrawPromiseOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const current = yield* db.memberPromise.findUnique({
        where: { id: promise.id },
        select: { status: true, sourceKey: true, text: true, dueAt: true },
      });

      if (current === null || current.status !== "open") return Option.none<StoredPromise>();

      const logged = yield* db.memberPromiseRevision.createMany({
        data: [
          {
            ...historyOf(promise, taskLogId),
            kind: "withdrawn",
            changeKey,
            byMemberId: withdrawal.authorId,
            previousSourceKey: current.sourceKey,
            previousText: current.text,
            previousDueAt: current.dueAt,
            confidence: withdrawal.confidence,
            extractorVersion: PROMISE_PROMPT_VERSION,
          },
        ],
        skipDuplicates: true,
      });

      if (logged.count === 0) return Option.none<StoredPromise>();

      yield* db.memberPromise.update({
        where: { id: promise.id },
        data: {
          status: "withdrawn",
          statusChangedAt: new Date(now),
          statusChangedById: withdrawal.authorId,
        },
      });

      return Option.some(promise);
    }),
  );
});

interface ReleasePromiseOptions {
  readonly promise: StoredPromise;
  readonly release: PromiseWithdrawal;
  readonly source: PromiseSource;
  readonly taskLogId: string | null;
}

const releasePromise = Effect.fn("dmExtras.promises.release")(function* ({
  promise,
  release,
  source,
  taskLogId,
}: ReleasePromiseOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;

  return yield* db.$transaction(
    Effect.gen(function* () {
      const current = yield* db.memberPromise.findUnique({
        where: { id: promise.id },
        select: { status: true, sourceKey: true, text: true, dueAt: true },
      });

      if (current === null || current.status !== "open") return Option.none<StoredPromise>();

      const logged = yield* db.memberPromiseRevision.createMany({
        data: [
          {
            ...historyOf(promise, taskLogId),
            kind: "released",
            changeKey: promiseLineKey(source, release.messageId),
            byMemberId: release.authorId,
            previousSourceKey: current.sourceKey,
            previousText: current.text,
            previousDueAt: current.dueAt,
            confidence: release.confidence,
            extractorVersion: PROMISE_PROMPT_VERSION,
          },
        ],
        skipDuplicates: true,
      });

      if (logged.count === 0) return Option.none<StoredPromise>();

      const releases = yield* db.memberPromiseRevision.findMany({
        where: { promiseId: promise.id, kind: "released" },
        select: { byMemberId: true },
      });
      const everyoneReleased =
        Array.isNonEmptyReadonlyArray(promise.counterpartMemberIds) &&
        Array.every(promise.counterpartMemberIds, (memberId) =>
          Array.some(releases, ({ byMemberId }) => byMemberId === memberId),
        );

      if (!everyoneReleased) return Option.none<StoredPromise>();

      yield* db.memberPromise.update({
        where: { id: promise.id },
        data: {
          status: "withdrawn",
          statusChangedAt: new Date(now),
          statusChangedById: release.authorId,
        },
      });

      return Option.some(promise);
    }),
  );
});

export interface ApplyPromiseChangesOptions {
  readonly source: PromiseSource;
  readonly stored: HashMap.HashMap<string, StoredPromise>;
  readonly settlement: Pick<PromiseSettlement, "revisions" | "withdrawals" | "releases">;
  readonly postOf: Readonly<Record<string, string | null>>;
  readonly taskLogId: string | null;
  readonly fromHistory?: boolean;
}

export const applyPromiseChanges = Effect.fn("dmExtras.promises.applyChanges")(function* ({
  source,
  stored,
  settlement,
  postOf,
  taskLogId,
  fromHistory = false,
}: ApplyPromiseChangesOptions) {
  const analytics = yield* AnalyticsService;

  const revised = yield* Effect.forEach(settlement.revisions, (revision) =>
    Effect.transposeMapOption(HashMap.get(stored, revision.alias), (promise) =>
      revisePromise({
        promise,
        revision,
        line: { source, messageId: revision.messageId, postOf },
        taskLogId,
      }),
    ).pipe(Effect.map(Option.flatten)),
  ).pipe(Effect.map(Array.getSomes));
  const withdrawn = yield* Effect.forEach(settlement.withdrawals, (withdrawal) =>
    Effect.transposeMapOption(HashMap.get(stored, withdrawal.alias), (promise) =>
      withdrawPromise({
        promise,
        withdrawal,
        changeKey: promiseLineKey(source, withdrawal.messageId),
        taskLogId,
      }),
    ).pipe(Effect.map(Option.flatten)),
  ).pipe(Effect.map(Array.getSomes));
  const released = yield* Effect.forEach(settlement.releases, (release) =>
    Effect.transposeMapOption(HashMap.get(stored, release.alias), (promise) =>
      releasePromise({ promise, release, source, taskLogId }),
    ).pipe(Effect.map(Option.flatten)),
  ).pipe(Effect.map(Array.getSomes));
  const changed = [...revised, ...withdrawn, ...released];

  yield* clearPromiseNotices(changed);

  const users = yield* userIdsOf(Array.map(changed, ({ ownerMemberId }) => ownerMemberId));
  const subjectOf = ({ ownerMemberId, organizationId }: StoredPromise) =>
    Option.map(HashMap.get(users, ownerMemberId), (userId) =>
      analytics.forSubject({ memberId: ownerMemberId, orgId: organizationId, userId }),
    );
  const historyMark = fromHistory ? { from_history: true } : {};
  const captureClosed = (promises: ReadonlyArray<StoredPromise>, by: "owner" | "counterpart") =>
    Effect.forEach(
      promises,
      (promise) =>
        pipe(
          subjectOf(promise),
          Effect.transposeMapOption((subject) =>
            subject.capture("promise_withdrawn", {
              promise_id: promise.id,
              source,
              by,
              ...historyMark,
            }),
          ),
        ),
      { discard: true },
    );

  yield* Effect.forEach(
    revised,
    (promise) =>
      pipe(
        subjectOf(promise),
        Effect.transposeMapOption((subject) =>
          subject.capture("promise_revised", {
            promise_id: promise.id,
            source,
            due_changed: promise.dueChanged,
            has_due: promise.hasDue,
            ...historyMark,
          }),
        ),
      ),
    { discard: true },
  );
  yield* captureClosed(withdrawn, "owner");
  yield* captureClosed(released, "counterpart");

  return { revised: revised.length, withdrawn: withdrawn.length, released: released.length };
});
