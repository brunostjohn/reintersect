import type { MemoryChangeKind, ReplyActionState } from "./replyTypes";
import type { LoadTurnReportOptions } from "./turnOutcomeTypes";
import type { CircleAgentActionRecord } from "./turnTypes";
import { scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Match, Option } from "effect";
import { localTimeLabel, memberTimeZone } from "./localTime";
import { ReplyFooterEntry } from "./replyTypes";
import {
  CHECK_BACK_FAILED_LINE,
  CHECK_BACK_SET_LINE,
  CHECK_BACK_UNCONFIRMED_LINE,
  checkBackSetLine,
  PIN_FAILED_LINE,
  PIN_UNCONFIRMED_LINE,
  pinnedLine,
} from "./reportCopy";

export const MEMORY_TEXT_TIMEOUT = Duration.seconds(2);

export const hasRecordedChange = (actions: ReadonlyArray<CircleAgentActionRecord>) =>
  Array.some(actions, ({ effect }) => effect === "write");

interface MemoryFactOptions {
  readonly memoryId: string;
  readonly circleId: string;
  readonly organizationId: string;
}

const memoryFact = Effect.fn("circleAgent.turnReport.memoryFact")(function* ({
  memoryId,
  circleId,
  organizationId,
}: MemoryFactOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemory
    .findFirst({
      where: {
        id: memoryId,
        organizationId,
        scopeKey: scopeKey({ kind: "circle", organizationId, teamId: circleId }),
      },
      select: { text: true },
    })
    .pipe(
      Effect.map((row) => Option.fromNullable(row?.text)),
      Effect.timeoutOption(MEMORY_TEXT_TIMEOUT),
      Effect.map(Option.flatten),
      Effect.catchTag("PrismaConnectionError", () => Effect.succeed(Option.none<string>())),
      Effect.catchAllDefect((cause) =>
        Effect.logWarning("Could not read a circle agent memory for the reply", {
          cause,
          memoryId,
        }).pipe(Effect.as(Option.none<string>())),
      ),
    );
});

interface CheckBackDueOptions {
  readonly checkBackId: string;
  readonly organizationId: string;
}

const checkBackDueAt = Effect.fn("circleAgent.turnReport.checkBackDueAt")(function* ({
  checkBackId,
  organizationId,
}: CheckBackDueOptions) {
  const db = yield* PrismaService;

  return yield* db.circleAgentCheckBack
    .findFirst({ where: { id: checkBackId, organizationId }, select: { dueAt: true } })
    .pipe(
      Effect.map((row) => Option.fromNullable(row?.dueAt)),
      Effect.timeoutOption(MEMORY_TEXT_TIMEOUT),
      Effect.map(Option.flatten),
      Effect.catchTag("PrismaConnectionError", () => Effect.succeed(Option.none<Date>())),
      Effect.catchAllDefect((cause) =>
        Effect.logWarning("Could not read a circle agent check back for the reply", {
          cause,
          checkBackId,
        }).pipe(Effect.as(Option.none<Date>())),
      ),
    );
});

const line = (text: string): ReplyFooterEntry => ReplyFooterEntry.line({ text });

const pinEntry = (action: CircleAgentActionRecord) =>
  Match.value(action.status).pipe(
    Match.when("succeeded", () =>
      Option.match(action.targetRef, {
        onNone: () => line(PIN_UNCONFIRMED_LINE),
        onSome: (name) => line(pinnedLine(name)),
      }),
    ),
    Match.when("failed", () => line(PIN_FAILED_LINE)),
    Match.when("started", () => line(PIN_UNCONFIRMED_LINE)),
    Match.exhaustive,
  );

const actionState = (status: CircleAgentActionRecord["status"]): ReplyActionState =>
  status === "started" ? "unknown" : status;

export const loadTurnReport = Effect.fn("circleAgent.loadTurnReport")(function* ({
  actions,
  member,
  circle,
  organizationId,
}: LoadTurnReportOptions) {
  const replyMember = { id: member.memberId, name: member.name };
  const replyCircle = { id: circle.id, name: circle.name };

  const loadFact = (action: CircleAgentActionRecord) =>
    Option.match(action.targetRef, {
      onNone: () => Effect.succeed<string | null>(null),
      onSome: (memoryId) =>
        memoryFact({ memoryId, circleId: circle.id, organizationId }).pipe(
          Effect.map(Option.getOrNull),
        ),
    });

  const memoryEntry = (action: CircleAgentActionRecord, kind: MemoryChangeKind) =>
    Effect.if(action.status === "succeeded", {
      onTrue: () =>
        Effect.map(loadFact(action), (fact) =>
          Match.value(kind).pipe(
            Match.when(
              "remember",
              (): ReplyFooterEntry => ReplyFooterEntry.remembered({ circle: replyCircle, fact }),
            ),
            Match.when(
              "forget",
              (): ReplyFooterEntry => ReplyFooterEntry.forgot({ circle: replyCircle, fact }),
            ),
            Match.exhaustive,
          ),
        ),
      onFalse: () =>
        Effect.succeed<ReplyFooterEntry>(ReplyFooterEntry.memoryChangeFailed({ kind })),
    });

  const scheduledEntry = (action: CircleAgentActionRecord) =>
    Option.match(action.targetRef, {
      onNone: () => Effect.succeed(line(CHECK_BACK_SET_LINE)),
      onSome: (checkBackId) =>
        Effect.map(checkBackDueAt({ checkBackId, organizationId }), (dueAt) =>
          Option.match(dueAt, {
            onNone: () => line(CHECK_BACK_SET_LINE),
            onSome: (date) =>
              line(checkBackSetLine(localTimeLabel(date, memberTimeZone(member.timeZone)))),
          }),
        ),
    });

  const checkBackEntry = (action: CircleAgentActionRecord) =>
    Match.value(action.status).pipe(
      Match.when("succeeded", () => scheduledEntry(action)),
      Match.when("failed", () => Effect.succeed(line(CHECK_BACK_FAILED_LINE))),
      Match.when("started", () => Effect.succeed(line(CHECK_BACK_UNCONFIRMED_LINE))),
      Match.exhaustive,
    );

  const entryFor = (action: CircleAgentActionRecord) =>
    Match.value(action.kind).pipe(
      Match.when("connection", () =>
        Effect.succeed<ReplyFooterEntry>(
          ReplyFooterEntry.action({
            toolkitSlug: Option.getOrNull(action.toolkit),
            state: actionState(action.status),
            targetUrl: Option.getOrNull(action.targetUrl),
            targetRef: Option.getOrNull(action.targetRef),
            failureCategory: Option.getOrNull(action.failureCategory),
            member: replyMember,
          }),
        ),
      ),
      Match.when("bookmark", () => Effect.succeed(pinEntry(action))),
      Match.when("checkBack", () => checkBackEntry(action)),
      Match.orElse((kind) => memoryEntry(action, kind)),
    );

  return yield* Effect.forEach(
    Array.filter(actions, ({ effect }) => effect === "write"),
    entryFor,
  );
});
