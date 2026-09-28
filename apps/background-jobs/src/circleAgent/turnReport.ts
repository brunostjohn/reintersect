import type { MemoryChangeKind, ReplyActionState } from "./replyTypes";
import type { LoadTurnReportOptions } from "./turnOutcomeTypes";
import type { CircleAgentActionRecord } from "./turnTypes";
import { scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Duration, Effect, Match, Option } from "effect";
import { ReplyFooterEntry } from "./replyTypes";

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
      Match.orElse((kind) => memoryEntry(action, kind)),
    );

  return yield* Effect.forEach(
    Array.filter(actions, ({ effect }) => effect === "write"),
    entryFor,
  );
});
