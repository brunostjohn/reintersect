import type { MemoryChangeKind, ReplyActionState, ReplyMember } from "#circleAgent/replyTypes";
import type { CircleAgentActionRecord } from "#circleAgent/turnTypes";
import type { DmPair } from "#dmExtras/types";
import { scopeKey } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Match, Option } from "effect";
import { ReplyFooterEntry } from "#circleAgent/replyTypes";
import { MEMORY_TEXT_TIMEOUT } from "#circleAgent/turnReport";
import { pairScopeOf } from "#dmExtras/memory/source";

interface PairMemoryFactOptions {
  readonly memoryId: string;
  readonly pair: DmPair;
}

const pairMemoryFact = Effect.fn("dmExtras.agent.report.memoryFact")(function* ({
  memoryId,
  pair,
}: PairMemoryFactOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemory
    .findFirst({
      where: {
        id: memoryId,
        organizationId: pair.organizationId,
        scopeKey: scopeKey(pairScopeOf(pair)),
      },
      select: { text: true },
    })
    .pipe(
      Effect.map((row) => Option.fromNullable(row?.text)),
      Effect.timeoutOption(MEMORY_TEXT_TIMEOUT),
      Effect.map(Option.flatten),
      Effect.catchTag("PrismaConnectionError", () => Effect.succeed(Option.none<string>())),
      Effect.catchAllDefect((cause) =>
        Effect.logWarning("Could not read a pair memory for the DM reply", {
          cause,
          memoryId,
        }).pipe(Effect.as(Option.none<string>())),
      ),
    );
});

const actionState = (status: CircleAgentActionRecord["status"]): ReplyActionState =>
  status === "started" ? "unknown" : status;

export interface LoadDmTurnReportOptions {
  readonly actions: ReadonlyArray<CircleAgentActionRecord>;
  readonly pair: DmPair;
  readonly member: ReplyMember;
}

export const loadDmTurnReport = Effect.fn("dmExtras.agent.report")(function* ({
  actions,
  pair,
  member,
}: LoadDmTurnReportOptions) {
  const memoryEntry = (action: CircleAgentActionRecord, kind: MemoryChangeKind) =>
    Effect.if(action.status === "succeeded", {
      onTrue: () =>
        Option.match(action.targetRef, {
          onNone: () => Effect.succeed<string | null>(null),
          onSome: (memoryId) =>
            pairMemoryFact({ memoryId, pair }).pipe(Effect.map(Option.getOrNull)),
        }).pipe(
          Effect.map((fact) =>
            kind === "remember"
              ? ReplyFooterEntry.rememberedForPair({ fact })
              : ReplyFooterEntry.forgotForPair({ fact }),
          ),
        ),
      onFalse: () => Effect.succeed(ReplyFooterEntry.memoryChangeFailed({ kind })),
    });

  const entryFor = (action: CircleAgentActionRecord) =>
    Match.value(action.kind).pipe(
      Match.when("connection", () =>
        Effect.succeed(
          Option.some(
            ReplyFooterEntry.action({
              toolkitSlug: Option.getOrNull(action.toolkit),
              state: actionState(action.status),
              targetUrl: Option.getOrNull(action.targetUrl),
              targetRef: Option.getOrNull(action.targetRef),
              failureCategory: Option.getOrNull(action.failureCategory),
              member,
            }),
          ),
        ),
      ),
      Match.when("remember", () => Effect.map(memoryEntry(action, "remember"), Option.some)),
      Match.when("forget", () => Effect.map(memoryEntry(action, "forget"), Option.some)),
      Match.orElse(() => Effect.succeed(Option.none<ReplyFooterEntry>())),
    );

  return yield* Effect.forEach(
    Array.filter(actions, ({ effect }) => effect === "write"),
    entryFor,
  ).pipe(Effect.map(Array.getSomes));
});
