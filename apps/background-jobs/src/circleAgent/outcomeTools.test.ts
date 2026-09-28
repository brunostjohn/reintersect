import type { Tool } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, Order } from "effect";
import { CircleAgentChoice, makeOutcomeTools, outcomeToolNames } from "./outcomeTools";

const CALL_OPTIONS = { toolCallId: "call", messages: [], context: {} };

const callTool = (target: Tool | undefined, input: unknown) =>
  Effect.tryPromise({
    try: () => Promise.resolve(target?.execute?.(input, CALL_OPTIONS)),
    catch: (cause) => String(cause),
  });

const sortedNames = (tools: object) => Array.sort(Object.keys(tools), Order.string);

const RECORDED = { recorded: true, message: expect.stringContaining("Recorded") };

const ALREADY_ENDED = { recorded: false, message: expect.stringContaining("already ended") };

describe("makeOutcomeTools", () => {
  it.effect("offers StartDecision only with decisions and StayQuiet only on follow-ups", () =>
    Effect.gen(function* () {
      const explicit = yield* makeOutcomeTools({ mode: "explicit", decisions: false });
      const explicitWithDecisions = yield* makeOutcomeTools({ mode: "explicit", decisions: true });
      const implicit = yield* makeOutcomeTools({ mode: "implicit", decisions: false });
      const implicitWithDecisions = yield* makeOutcomeTools({ mode: "implicit", decisions: true });

      expect(sortedNames(explicit.tools)).toStrictEqual(["Reply", "StartRun"]);
      expect(sortedNames(explicitWithDecisions.tools)).toStrictEqual([
        "Reply",
        "StartDecision",
        "StartRun",
      ]);
      expect(sortedNames(implicit.tools)).toStrictEqual(["Reply", "StartRun", "StayQuiet"]);
      expect(sortedNames(implicitWithDecisions.tools)).toStrictEqual([
        "Reply",
        "StartDecision",
        "StartRun",
        "StayQuiet",
      ]);
    }),
  );

  it.effect("names exactly the tools it includes", () =>
    Effect.gen(function* () {
      const combinations = Array.flatMap(["explicit", "implicit"] as const, (mode) =>
        Array.map([false, true], (decisions) => ({ mode, decisions })),
      );

      yield* Effect.forEach(combinations, (options) =>
        Effect.map(makeOutcomeTools(options), ({ tools }) =>
          expect(Array.sort(outcomeToolNames(options), Order.string)).toStrictEqual(
            sortedNames(tools),
          ),
        ),
      );
    }),
  );

  it.effect("records nothing until an outcome tool runs", () =>
    Effect.gen(function* () {
      const { choice } = yield* makeOutcomeTools({ mode: "implicit", decisions: true });

      expect(yield* choice).toStrictEqual(Option.none());
    }),
  );

  it.effect("records each outcome as its choice", () =>
    Effect.gen(function* () {
      const reply = yield* makeOutcomeTools({ mode: "implicit", decisions: true });
      const run = yield* makeOutcomeTools({ mode: "implicit", decisions: true });
      const decision = yield* makeOutcomeTools({ mode: "implicit", decisions: true });
      const quiet = yield* makeOutcomeTools({ mode: "implicit", decisions: true });

      expect(yield* callTool(reply.tools.Reply, { message: "The rollout ships Friday." })).toEqual(
        RECORDED,
      );
      expect(
        yield* callTool(run.tools.StartRun, {
          acknowledgement: "Starting a run to draft the incident timeline.",
          brief: "Draft the incident timeline from this conversation.",
        }),
      ).toEqual(RECORDED);
      expect(yield* callTool(decision.tools.StartDecision, {})).toEqual(RECORDED);
      expect(yield* callTool(quiet.tools.StayQuiet, {})).toEqual(RECORDED);

      expect(yield* reply.choice).toStrictEqual(
        Option.some(CircleAgentChoice.Reply({ message: "The rollout ships Friday." })),
      );
      expect(yield* run.choice).toStrictEqual(
        Option.some(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting a run to draft the incident timeline.",
            brief: "Draft the incident timeline from this conversation.",
          }),
        ),
      );
      expect(yield* decision.choice).toStrictEqual(Option.some(CircleAgentChoice.StartDecision()));
      expect(yield* quiet.choice).toStrictEqual(Option.some(CircleAgentChoice.StayQuiet()));
    }),
  );

  it.effect("keeps the first outcome and refuses every later one", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools({ mode: "implicit", decisions: true });

      const first = yield* callTool(tools.StartDecision, {});
      const second = yield* callTool(tools.Reply, { message: "A later answer." });
      const third = yield* callTool(tools.StayQuiet, {});

      expect(first).toEqual(RECORDED);
      expect(second).toEqual(ALREADY_ENDED);
      expect(third).toEqual(ALREADY_ENDED);
      expect(yield* choice).toStrictEqual(Option.some(CircleAgentChoice.StartDecision()));
    }),
  );

  it.effect("rejects input past the length limits without recording a choice", () =>
    Effect.gen(function* () {
      const { tools, choice } = yield* makeOutcomeTools({ mode: "explicit", decisions: false });

      const invalidCalls = [
        callTool(tools.Reply, { message: "a".repeat(2001) }),
        callTool(tools.Reply, { message: "" }),
        callTool(tools.StartRun, { acknowledgement: "a".repeat(201), brief: "Draft it." }),
        callTool(tools.StartRun, { acknowledgement: "Starting a run.", brief: "a".repeat(4001) }),
      ];
      const outcomes = yield* Effect.forEach(invalidCalls, Effect.exit);

      expect(Array.map(outcomes, ({ _tag }) => _tag)).toStrictEqual([
        "Failure",
        "Failure",
        "Failure",
        "Failure",
      ]);
      expect(yield* choice).toStrictEqual(Option.none());

      expect(yield* callTool(tools.Reply, { message: "a".repeat(2000) })).toEqual(RECORDED);
    }),
  );
});
