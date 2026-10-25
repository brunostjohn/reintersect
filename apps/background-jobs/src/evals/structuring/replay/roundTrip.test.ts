import type { AiObservability } from "@reintersect/effect/services";
import type { CardModelRequest, CardModelResponse } from "#circleChat/cards/model";
import type { CardContext } from "#circleChat/cards/types";
import type { SeenPrompt } from "#evals/structuring/replay/testFixtures";
import { describe, expect, it } from "@effect/vitest";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { CardTaskModel } from "#circleChat/cards/model";
import { runSettledTask, runStatusTask } from "#circleChat/cards/tasks";
import { promptText } from "#circleChat/prompts/cache";
import { STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION } from "#circleChat/prompts/cards";
import { minutesAfter } from "#circleChat/testFixtures";
import { decodeLines } from "#evals/structuring/replay/load";
import {
  SettledLabelSchema,
  SettledLoggedRowSchema,
  StatusLoggedRowSchema,
} from "#evals/structuring/replay/schema";
import { planSettled, replayLabelOf } from "#evals/structuring/replay/settled";
import { planStatus } from "#evals/structuring/replay/status";
import {
  AGREED_MESSAGES,
  cardContextOf,
  loggedLine,
  NOW_MS,
  PROPOSAL_THUMB,
  REACTED_AT_MS,
  SAM_WAIT,
  settledLabel,
} from "#evals/structuring/replay/testFixtures";

const context: CardContext = {
  ...cardContextOf(AGREED_MESSAGES, [PROPOSAL_THUMB]),
  events: [
    {
      kind: "decision",
      state: "published",
      at: minutesAfter(2),
      decisionId: "decision-1",
      title: "Pricing page ships Friday",
    },
  ],
};

const environment = { context, requestKey: "request-1", nowMs: NOW_MS, ultrafast: false };

const SETTLED_INPUT = {
  card: context.card,
  messages: context.messages,
  people: context.people,
  state: context.state,
  timedReactions: context.timedReactions,
  agreementCleared: null,
  ask: { trigger: "candidate", atMs: NOW_MS, heardThroughMs: REACTED_AT_MS },
};

const capturingModel = (seen: Ref.Ref<ReadonlyArray<SeenPrompt>>) =>
  Layer.succeed(
    CardTaskModel,
    new CardTaskModel({
      generate: <A, I extends Record<string, unknown>>(request: CardModelRequest<A, I>) =>
        Ref.update(seen, (prompts) => [
          ...prompts,
          { call: request.call, prompt: request.prompt },
        ]).pipe(Effect.as<CardModelResponse<A>>({ value: Option.none(), costUsd: Option.none() })),
    }),
  );

const workerPrompts = <A, E>(task: Effect.Effect<A, E, CardTaskModel | AiObservability>) =>
  Effect.gen(function* () {
    const seen = yield* Ref.make<ReadonlyArray<SeenPrompt>>([]);

    const result = yield* task.pipe(
      Effect.provide(Layer.mergeAll(capturingModel(seen), AiObservabilityDisabled)),
    );
    const prompts = yield* Ref.get(seen);

    return {
      result,
      initial: Array.filterMap(prompts, ({ call, prompt }) =>
        Option.liftPredicate(prompt, () => call === "initial"),
      ),
    };
  });

describe("structuring replay round trip", () => {
  it.effect("rebuilds the settled prompt the worker sent, timed at the logged ask", () =>
    Effect.gen(function* () {
      const { result, initial } = yield* workerPrompts(runSettledTask(environment));
      const { ask, logged } = Option.getOrThrow(result);

      const decoded = decodeLines({
        text: loggedLine({
          id: "row-1",
          task: "settled",
          createdAtMs: NOW_MS + 4000,
          promptVersion: logged.promptVersion,
          input: logged.input,
        }),
        schema: SettledLoggedRowSchema,
      });
      const plan = planSettled(
        Option.getOrThrow(Array.head(decoded.rows)),
        settledLabel({ id: "row-1" }),
      );

      expect(decoded.failures).toEqual([]);
      expect(initial).toEqual([plan.prompt]);
      expect(Option.map(plan.ask, ({ trigger }) => trigger)).toEqual(Option.some(ask.trigger));
      expect(plan.card.reactions).toEqual(context.reactions);
    }),
  );

  it.effect("rebuilds the status prompt at the row's time and leaves the logged events out", () =>
    Effect.gen(function* () {
      const { result, initial } = yield* workerPrompts(runStatusTask(environment));

      const decoded = decodeLines({
        text: loggedLine({
          id: "row-2",
          task: "status",
          createdAtMs: NOW_MS,
          promptVersion: result.promptVersion,
          input: result.input,
        }),
        schema: StatusLoggedRowSchema,
      });
      const row = Option.getOrThrow(Array.head(decoded.rows));
      const plan = planStatus(row, { phase: "agreed", waitingOn: [] });

      expect(decoded.failures).toEqual([]);
      expect(row.input.events).toHaveLength(1);
      expect(initial).toEqual([plan.prompt]);
      expect(promptText(plan.prompt)).not.toContain("Decision published");
    }),
  );

  it.effect("rebuilds the request close prompt for a run only a waited-on reply asked for", () =>
    Effect.gen(function* () {
      const { result, initial } = yield* workerPrompts(
        runStatusTask(environment, Option.some(["m-reply"])),
      );

      const decoded = decodeLines({
        text: loggedLine({
          id: "row-3",
          task: "status",
          createdAtMs: NOW_MS,
          promptVersion: result.promptVersion,
          input: result.input,
        }),
        schema: StatusLoggedRowSchema,
      });
      const row = Option.getOrThrow(Array.head(decoded.rows));
      const plan = planStatus(row, { phase: "done", waitingOn: [] });

      expect(decoded.failures).toEqual([]);
      expect(row.input.closingReplyIds).toEqual(["m-reply"]);
      expect(result.promptVersion).toBe(STRUCTURING_REQUEST_CLOSE_PROMPT_VERSION);
      expect(initial).toEqual([plan.prompt]);
      expect(promptText(plan.prompt)).toContain("the conversation opened with someone asking");
    }),
  );

  it.effect("rebuilds the status prompt with the outside waits the worker listed", () =>
    Effect.gen(function* () {
      const { result, initial } = yield* workerPrompts(
        runStatusTask({ ...environment, context: { ...context, externalWaits: [SAM_WAIT] } }),
      );

      const decoded = decodeLines({
        text: loggedLine({
          id: "row-4",
          task: "status",
          createdAtMs: NOW_MS,
          promptVersion: result.promptVersion,
          input: result.input,
        }),
        schema: StatusLoggedRowSchema,
      });

      expect(decoded.failures).toEqual([]);

      const row = Option.getOrThrow(Array.head(decoded.rows));
      const plan = planStatus(row, { phase: "waiting", waitingOn: [] });

      expect(row.input.externalWaits).toEqual([{ handle: "x1", ...SAM_WAIT }]);
      expect(initial).toEqual([plan.prompt]);
      expect(promptText(plan.prompt)).toContain("- x1 Sam Lee: Send the security questionnaire");
    }),
  );

  it("lists a row that does not decode by line and id without echoing its content", () => {
    const line = (id: string, logged: unknown) =>
      loggedLine({ id, task: "settled", createdAtMs: NOW_MS, promptVersion: "v", input: logged });

    const decoded = decodeLines({
      text: Array.join(
        [
          line("row-ok", SETTLED_INPUT),
          "",
          line("row-extra", { ...SETTLED_INPUT, extra: "secret words" }),
          line("row-text", {
            ...SETTLED_INPUT,
            messages: [{ ...AGREED_MESSAGES[0], text: 42 }],
          }),
          "not json",
        ],
        "\n",
      ),
      schema: SettledLoggedRowSchema,
    });

    expect(decoded.lines).toBe(4);
    expect(Array.map(decoded.rows, ({ id }) => id)).toEqual(["row-ok"]);
    expect(Array.map(decoded.failures, ({ line: at, id }) => [at, id])).toEqual([
      [3, "row-extra"],
      [4, "row-text"],
      [5, null],
    ]);
    expect(decoded.failures[0]?.reason).toContain("input.extra");
    expect(decoded.failures[1]?.reason).toContain("input.messages.0.text");
    expect(
      Array.join(
        Array.map(decoded.failures, ({ reason }) => reason),
        " ",
      ),
    ).not.toContain("secret");
  });

  it("keeps only the verdict from a logged settled output of any shape", () => {
    const line = (id: string, output: unknown) =>
      loggedLine({
        id,
        task: "settled",
        createdAtMs: NOW_MS,
        promptVersion: "v",
        input: SETTLED_INPUT,
        output,
      });

    const decoded = decodeLines({
      text: Array.join(
        [
          line("row-verdict", {
            agreed: true,
            statement: "Ship the pricing page on Friday",
            evidenceMessageIds: ["m-1", "m-2"],
            confidence: 0.9,
          }),
          line("row-proposals", { proposals: [] }),
          line("row-none", null),
        ],
        "\n",
      ),
      schema: SettledLoggedRowSchema,
    });

    expect(decoded.failures).toEqual([]);
    expect(Array.map(decoded.rows, ({ output }) => output)).toEqual([{ agreed: true }, {}, null]);
  });

  it("fills a sparse settled label with defaults and places it on the row's own post", () => {
    const row = Option.getOrThrow(
      Array.head(
        decodeLines({
          text: loggedLine({
            id: "row-1",
            task: "settled",
            createdAtMs: NOW_MS,
            promptVersion: "v",
            input: SETTLED_INPUT,
          }),
          schema: SettledLoggedRowSchema,
        }).rows,
      ),
    );
    const labels = decodeLines({
      text: Array.join(
        [
          JSON.stringify({ id: "row-1", agreed: true, acceptIds: null }),
          JSON.stringify({
            id: "row-1",
            agreed: false,
            postId: "post-9",
            class: "pushback",
            hard: true,
            proposalIds: ["m-1"],
            acceptIds: ["m-2"],
            alternateIds: [["m-1", "m-2"]],
          }),
          JSON.stringify({ id: "row-1", agreed: true, class: "maybe" }),
        ],
        "\n",
      ),
      schema: SettledLabelSchema,
    });

    expect(Array.map(labels.rows, (label) => replayLabelOf(row, label))).toEqual([
      {
        agreed: true,
        postId: context.card.id,
        class: null,
        hard: false,
        proposalIds: [],
        acceptIds: [],
        alternateIds: [],
      },
      {
        agreed: false,
        postId: "post-9",
        class: "pushback",
        hard: true,
        proposalIds: ["m-1"],
        acceptIds: ["m-2"],
        alternateIds: [["m-1", "m-2"]],
      },
    ]);
    expect(Array.map(labels.failures, ({ line }) => line)).toEqual([3]);
    expect(labels.failures[0]?.reason).toContain("class");
  });
});
