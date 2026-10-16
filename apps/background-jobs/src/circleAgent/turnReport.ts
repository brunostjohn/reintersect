import type { MemoryChangeKind, ReplyActionState } from "./replyTypes";
import type { LoadTurnReportOptions } from "./turnOutcomeTypes";
import type { CircleAgentActionRecord } from "./turnTypes";
import { scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Match, Option } from "effect";
import { INTEGRATION_LEDGER_TOOLKIT, integrationBlockReportEntry } from "./integrationBlocks";
import { ReplyFooterEntry } from "./replyTypes";
import {
  CHECK_BACK_FAILED_LINE,
  CHECK_BACK_UNCONFIRMED_LINE,
  PIN_FAILED_LINE,
  PIN_UNCONFIRMED_LINE,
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

const line = (text: string): ReplyFooterEntry => ReplyFooterEntry.line({ text });

const pinEntry = (status: CircleAgentActionRecord["status"]) =>
  Match.value(status).pipe(
    Match.when("succeeded", () => Option.none<ReplyFooterEntry>()),
    Match.when("failed", () => Option.some(line(PIN_FAILED_LINE))),
    Match.when("started", () => Option.some(line(PIN_UNCONFIRMED_LINE))),
    Match.exhaustive,
  );

const checkBackEntry = (status: CircleAgentActionRecord["status"]) =>
  Match.value(status).pipe(
    Match.when("succeeded", () => Option.none<ReplyFooterEntry>()),
    Match.when("failed", () => Option.some(line(CHECK_BACK_FAILED_LINE))),
    Match.when("started", () => Option.some(line(CHECK_BACK_UNCONFIRMED_LINE))),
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

  const entryFor = (action: CircleAgentActionRecord) =>
    Match.value(action.kind).pipe(
      Match.when(
        (kind) =>
          kind === "connection" && action.toolkit.pipe(Option.contains(INTEGRATION_LEDGER_TOOLKIT)),
        () => integrationBlockReportEntry(action, organizationId),
      ),
      Match.when("connection", () =>
        Effect.succeed(
          Option.some(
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
      ),
      Match.when("bookmark", () => Effect.succeed(pinEntry(action.status))),
      Match.when("checkBack", () => Effect.succeed(checkBackEntry(action.status))),
      Match.orElse((kind) => Effect.map(memoryEntry(action, kind), Option.some)),
    );

  return yield* Effect.forEach(
    Array.filter(actions, ({ effect }) => effect === "write"),
    entryFor,
  ).pipe(Effect.map(Array.getSomes));
});
