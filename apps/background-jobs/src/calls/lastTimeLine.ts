import type { MemoryScopeCircle, MemorySubject } from "@reintersect/agent-memory";
import { AgentMemory, scopeKey } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Option, pipe, String } from "effect";
import { memoryExtrasOn } from "#memory/extrasFlag";

export const CALL_LAST_TIME_LINE_MAX_LENGTH = 140;

export const CALL_LAST_TIME_WORK_STATE_WINDOW = Duration.days(30);

const CALL_LAST_TIME_LINE_JOB = "calls.lastTimeLine";

const TRAILING_BREAK = /[\s,;:.]+$/u;

export type CallLastTimeSource = "previous_call" | "decision" | "work_state";

export interface CallLastTimeLine {
  readonly source: CallLastTimeSource;
  readonly text: string;
}

export interface CallLastTimeLineCall {
  readonly id: string;
  readonly organizationId: string;
  readonly postId: string;
  readonly teamId: string;
}

const clipLastTimeLine = (text: string) => {
  const collapsed = text.replace(/\s+/gu, " ").trim();

  if (collapsed.length <= CALL_LAST_TIME_LINE_MAX_LENGTH) return collapsed;

  const cut = collapsed.slice(0, CALL_LAST_TIME_LINE_MAX_LENGTH - 1);
  const boundary = cut.lastIndexOf(" ");
  const words = boundary > 0 ? cut.slice(0, boundary) : cut;

  return `${words.replace(TRAILING_BREAK, "")}…`;
};

const circleScope = (call: CallLastTimeLineCall): MemoryScopeCircle => ({
  kind: "circle",
  organizationId: call.organizationId,
  teamId: call.teamId,
});

const previousCallHeadline = Effect.fn("calls.lastTimeLine.previousCall")(function* (
  call: CallLastTimeLineCall,
) {
  const db = yield* PrismaService;

  const previous = yield* db.call.findFirst({
    where: {
      postId: call.postId,
      id: { not: call.id },
      status: "ended",
      processingStatus: "ready",
    },
    select: { summary: true },
    orderBy: [{ endedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
  });

  return pipe(
    Option.fromNullable(previous),
    Option.flatMapNullable(({ summary }) => summary?.headline),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
  );
});

const postDecision = Effect.fn("calls.lastTimeLine.postDecision")(function* (
  call: CallLastTimeLineCall,
) {
  const db = yield* PrismaService;

  const nowMillis = yield* Clock.currentTimeMillis;
  const decision = yield* db.agentMemory.findFirst({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      organizationId: call.organizationId,
      scopeKey: scopeKey(circleScope(call)),
      kind: "decision",
      provenance: { some: { postId: call.postId } },
      OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMillis) } }],
    },
    select: { text: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });

  return Option.map(Option.fromNullable(decision), ({ text }) => text);
});

export interface CallLastTimeLineOptions {
  readonly call: CallLastTimeLineCall;
  readonly subject: MemorySubject;
}

const recentWorkState = Effect.fn("calls.lastTimeLine.workState")(function* ({
  call,
  subject,
}: CallLastTimeLineOptions) {
  const agentMemory = yield* AgentMemory;

  const nowMillis = yield* Clock.currentTimeMillis;
  const found = yield* agentMemory.latestWorkState({
    notBefore: new Date(nowMillis - Duration.toMillis(CALL_LAST_TIME_WORK_STATE_WINDOW)),
    scope: circleScope(call),
    subject,
  });

  return Option.map(found, ({ text }) => text);
});

const lastTimeLine = (source: CallLastTimeSource, text: string) =>
  Option.some<CallLastTimeLine>({ source, text: clipLastTimeLine(text) }).pipe(
    Option.filter(({ text: clipped }) => String.isNonEmpty(clipped)),
  );

export const callLastTimeLine = Effect.fn("calls.lastTimeLine")(function* ({
  call,
  subject,
}: CallLastTimeLineOptions) {
  const extrasOn = yield* memoryExtrasOn({
    job: CALL_LAST_TIME_LINE_JOB,
    organizationId: call.organizationId,
    userId: subject.userId,
  });

  if (!extrasOn) return Option.none<CallLastTimeLine>();

  const previous = yield* previousCallHeadline(call);

  if (Option.isSome(previous)) return lastTimeLine("previous_call", previous.value);

  const decision = yield* postDecision(call);

  if (Option.isSome(decision)) return lastTimeLine("decision", decision.value);

  const workState = yield* recentWorkState({ call, subject });

  return Option.flatMap(workState, (text) => lastTimeLine("work_state", text));
});
