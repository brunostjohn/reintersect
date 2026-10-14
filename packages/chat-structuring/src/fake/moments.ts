import type { DerivedOptions, FakeStructuringEvent } from "./types.ts";
import { Array, Option } from "effect";
import { type ChatScript, isEventKind, type ScriptCall } from "#script/index";
import { CALL_TOPIC_DELAY_MS, CARD_DELAY_MS, jittered } from "./timing.ts";

export const cardMoments = ({ script, placed, prng }: DerivedOptions) => {
  const openedAt = new Map(
    Array.filterMap(placed, (event) =>
      event.kind === "opened"
        ? Option.some([event.conversation, event.atMs] as const)
        : Option.none(),
    ),
  );
  const momentAt = (conversation: string, atMs: number) =>
    Math.max(atMs + jittered(prng, CARD_DELAY_MS), (openedAt.get(conversation) ?? 0) + 1);
  const momentKey = (conversation: string, atMs: number) => `${conversation}:${atMs}`;
  const statusMoments = Array.map(
    script.expectations.status,
    (expectation) => [expectation, momentAt(expectation.conversation, expectation.atMs)] as const,
  );
  const statusAt = new Map(
    Array.map(
      statusMoments,
      ([expectation, atMs]) =>
        [momentKey(expectation.conversation, expectation.atMs), atMs] as const,
    ),
  );

  const statuses = Array.flatMap(
    statusMoments,
    ([expectation, atMs]): ReadonlyArray<FakeStructuringEvent> => {
      const { conversation, phase, waitingOn, why } = expectation;
      const status: FakeStructuringEvent = {
        kind: "status",
        atMs,
        conversation,
        phase,
        waitingOn,
        why,
      };

      return expectation.line === undefined
        ? [status]
        : [status, { kind: "line", atMs, conversation, line: expectation.line }];
    },
  );
  const agreed = Array.map(
    script.expectations.agreed,
    (expectation): FakeStructuringEvent => ({
      kind: "agreed",
      atMs:
        statusAt.get(momentKey(expectation.conversation, expectation.atMs)) ??
        momentAt(expectation.conversation, expectation.atMs),
      conversation: expectation.conversation,
      statement: expectation.statement,
      evidenceMessageIds: expectation.evidenceMessageIds,
    }),
  );

  return [...statuses, ...agreed];
};

export const cards = (script: ChatScript) => [
  ...Array.map(
    Array.filter(script.events, isEventKind("agentRun")),
    (run): FakeStructuringEvent => ({
      kind: "runCard",
      atMs: run.atMs,
      runId: run.runId,
      conversation: run.conversation,
      state: run.state,
      title: run.title,
    }),
  ),
  ...Array.flatMap(
    Array.filter(script.events, isEventKind("call")),
    (call: ScriptCall): ReadonlyArray<FakeStructuringEvent> => [
      {
        kind: "callCard",
        atMs: call.atMs,
        callId: call.callId,
        circleId: call.circleId,
        state: call.state,
      },
      ...Array.map(
        call.topics,
        (topic): FakeStructuringEvent => ({
          kind: "callTopic",
          atMs: call.atMs + CALL_TOPIC_DELAY_MS,
          callId: call.callId,
          ...topic,
        }),
      ),
    ],
  ),
];
