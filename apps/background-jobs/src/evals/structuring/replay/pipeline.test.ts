import type {
  ChatMessage,
  SettledOutput,
  SettledProposal,
} from "@reintersect/chat-structuring/contract";
import type { TaskRoute } from "#circleChat/route/types";
import type { StatusLoggedInput } from "#evals/structuring/replay/schema";
import type { SeenPrompt } from "#evals/structuring/replay/testFixtures";
import type { AnsweredCall } from "#evals/structuring/replay/types";
import { describe, expect, it } from "@effect/vitest";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, Layer, Option, Ref } from "effect";
import { STRUCTURING_SETTLED_PROMPT_VERSION } from "#circleChat/prompts/cards";
import { DEFAULT_TASK_ROUTES } from "#circleChat/route/config";
import { chatMessage, minutesAfter } from "#circleChat/testFixtures";
import { decodeLines } from "#evals/structuring/replay/load";
import { SettledLoggedRowSchema, StatusLoggedRowSchema } from "#evals/structuring/replay/schema";
import { planSettled, replaySettled } from "#evals/structuring/replay/settled";
import { planStatus, replayStatus } from "#evals/structuring/replay/status";
import {
  AGREED_MESSAGES,
  cardContextOf,
  loggedLine,
  NO_GATE,
  NOW_MS,
  PROPOSAL_THUMB,
  REACTED_AT_MS,
  SAM_WAIT,
  scriptedModel,
  settledLabel,
} from "#evals/structuring/replay/testFixtures";
import { PRODUCTION_GATE } from "#evals/structuring/replay/types";

const routeFor = (task: "settled" | "status"): TaskRoute => ({
  task,
  primary: DEFAULT_TASK_ROUTES[task],
  shadow: Option.none(),
  fallback: DEFAULT_TASK_ROUTES[task],
});

const SHIP_FRIDAY: SettledProposal = {
  proposalId: "m-1",
  kind: "plan",
  commits: true,
  acceptanceIds: ["m-2"],
  objectionIds: [],
  statement: "Ship the pricing page on Friday",
};

const AGREED: SettledOutput = { proposals: [SHIP_FRIDAY] };

const settledRow = (messages: Array.NonEmptyReadonlyArray<ChatMessage>) => {
  const context = cardContextOf(
    messages,
    Array.filter([PROPOSAL_THUMB], ({ messageId }) =>
      Array.some(messages, ({ id }) => id === messageId),
    ),
  );

  return Option.getOrThrow(
    Array.head(
      decodeLines({
        text: loggedLine({
          id: "row-settled",
          task: "settled",
          createdAtMs: NOW_MS,
          promptVersion: STRUCTURING_SETTLED_PROMPT_VERSION,
          input: {
            card: context.card,
            messages,
            people: context.people,
            state: context.state,
            timedReactions: context.timedReactions,
            agreementCleared: null,
            ask: { trigger: "candidate", atMs: NOW_MS, heardThroughMs: REACTED_AT_MS },
          },
        }),
        schema: SettledLoggedRowSchema,
      }).rows,
    ),
  );
};

interface SettledRunOptions {
  readonly messages: Array.NonEmptyReadonlyArray<ChatMessage>;
  readonly answers: ReadonlyArray<unknown>;
  readonly reused?: Option.Option<AnsweredCall<SettledOutput>>;
}

const replaySettledWith = ({ messages, answers, reused = Option.none() }: SettledRunOptions) =>
  Effect.gen(function* () {
    const seen = yield* Ref.make<ReadonlyArray<SeenPrompt>>([]);

    const result = yield* replaySettled({
      plan: planSettled(settledRow(messages), settledLabel()),
      route: routeFor("settled"),
      reused,
    }).pipe(
      Effect.provide(Layer.mergeAll(scriptedModel({ answers, seen }), AiObservabilityDisabled)),
    );

    return { result, calls: (yield* Ref.get(seen)).length };
  });

describe("settled replay records what production would record", () => {
  it.effect("gates a reused answer without calling the model", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* replaySettledWith({
        messages: AGREED_MESSAGES,
        answers: [],
        reused: Option.some({
          _tag: "Answered",
          first: AGREED,
          firstProblems: [],
          last: AGREED,
          problems: [],
          repaired: false,
          valid: true,
          costUsd: 0.004,
          latencyMs: 1200,
          fallbackReason: null,
        }),
      });

      expect(calls).toBe(0);
      expect(result.answer).toMatchObject({ _tag: "Answered", costUsd: 0.004 });
      expect(result.gates.messages.recordedProposalId).toBe("m-1");
    }),
  );

  it.effect("records an answer that passes the checks and the anchor", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* replaySettledWith({
        messages: AGREED_MESSAGES,
        answers: [AGREED],
      });

      expect(calls).toBe(1);
      expect(result.trigger).toBe("candidate");
      expect(result.label).toEqual({
        agreed: true,
        postId: "card-1",
        class: null,
        hard: false,
        proposalIds: [],
        acceptIds: [],
        alternateIds: [],
      });
      expect(result.stages).toEqual({
        model: true,
        validated: true,
        anchored: true,
        recorded: true,
      });
      expect(result.gates.messages).toEqual({
        anchoredProposalId: "m-1",
        evidenceMessageIds: ["m-1", "m-2"],
        recordedProposalId: "m-1",
      });
      expect(result.gates.reactions).toEqual({
        anchoredProposalId: "m-1",
        evidenceMessageIds: ["m-1", "m-2"],
        recordedProposalId: "m-1",
      });
    }),
  );

  it.effect(
    "takes an acceptance that is only a reaction under the reactions gate and not under the messages gate",
    () =>
      Effect.gen(function* () {
        const { result } = yield* replaySettledWith({
          messages: AGREED_MESSAGES,
          answers: [{ proposals: [{ ...SHIP_FRIDAY, acceptanceIds: [] }] }],
        });

        expect(result.gates.messages).toEqual(NO_GATE);
        expect(result.gates.reactions).toEqual({
          anchoredProposalId: "m-1",
          evidenceMessageIds: ["m-1"],
          recordedProposalId: "m-1",
        });
        expect(result.stages).toMatchObject({
          anchored: PRODUCTION_GATE === "reactions",
          recorded: PRODUCTION_GATE === "reactions",
        });
      }),
  );

  it.effect(
    "repairs an answer with an empty statement once and records nothing when it stays invalid",
    () =>
      Effect.gen(function* () {
        const blank = { proposals: [{ ...SHIP_FRIDAY, statement: "" }] };
        const { result, calls } = yield* replaySettledWith({
          messages: AGREED_MESSAGES,
          answers: [blank, blank],
        });

        expect(calls).toBe(2);
        expect(result.stages).toEqual({
          model: true,
          validated: false,
          anchored: false,
          recorded: false,
        });
        expect(result.answer).toMatchObject({ _tag: "Answered", repaired: true, valid: false });
        expect(result.gates).toEqual({ messages: NO_GATE, reactions: NO_GATE });
      }),
  );

  it.effect("makes no call when the current rules no longer ask", () =>
    Effect.gen(function* () {
      const { result, calls } = yield* replaySettledWith({
        messages: Array.make(
          chatMessage({
            id: "m-9",
            authorId: "ada",
            text: "the deploy logs are in the usual bucket",
            createdAt: minutesAfter(0),
          }),
        ),
        answers: [AGREED],
      });

      expect(calls).toBe(0);
      expect(result.trigger).toBeNull();
      expect(result.answer).toEqual({ _tag: "NotAsked" });
      expect(result.stages.recorded).toBe(false);
    }),
  );
});

const QUESTION = Array.make(
  chatMessage({
    id: "q-1",
    authorId: "ada",
    text: "@kai what are the public API limits for Bramble?",
    mentions: ["kai"],
    createdAt: minutesAfter(0),
  }),
);

const WAITING_ON_KAI = {
  statusId: "waiting",
  waitingOn: ["kai"],
  waitingOnRoom: false,
  evidenceMessageIds: ["q-1"],
  confidence: 0.9,
  relayed: [],
};

const replayStatusWith = (
  answers: ReadonlyArray<unknown>,
  logged: Pick<StatusLoggedInput, "externalWaits"> = {},
) =>
  Effect.gen(function* () {
    const seen = yield* Ref.make<ReadonlyArray<SeenPrompt>>([]);
    const context = cardContextOf(QUESTION, []);
    const row = Option.getOrThrow(
      Array.head(
        decodeLines({
          text: loggedLine({
            id: "row-status",
            task: "status",
            createdAtMs: NOW_MS,
            promptVersion: "status-test",
            input: {
              card: context.card,
              messages: QUESTION,
              events: [],
              statusSet: DEFAULT_STATUS_SET,
              people: context.people,
              state: context.state,
              timedReactions: [],
              ...logged,
            },
          }),
          schema: StatusLoggedRowSchema,
        }).rows,
      ),
    );

    return yield* replayStatus({
      plan: planStatus(row, { phase: "waiting", waitingOn: ["kai"] }),
      route: routeFor("status"),
    }).pipe(
      Effect.provide(Layer.mergeAll(scriptedModel({ answers, seen }), AiObservabilityDisabled)),
    );
  });

describe("status replay resolves the answer through the status machine", () => {
  it.effect("moves the card to waiting on the person the valid answer names", () =>
    Effect.gen(function* () {
      const result = yield* replayStatusWith([WAITING_ON_KAI]);

      expect(result.model).toEqual({ phase: "waiting", waitingOn: ["kai"], waitingOnRoom: false });
      expect(result.final).toEqual({ phase: "waiting", waitingOn: ["kai"], waitingOnRoom: false });
      expect(result.changed).toBe(true);
    }),
  );

  it.effect("falls back to the rules when the answer fails the checks after repair", () =>
    Effect.gen(function* () {
      const unknown = {
        statusId: "shipping",
        waitingOn: [],
        waitingOnRoom: false,
        evidenceMessageIds: [],
        confidence: 0.9,
        relayed: [],
      };
      const result = yield* replayStatusWith([unknown, unknown]);

      expect(result.answer).toMatchObject({ _tag: "Answered", repaired: true, valid: false });
      expect(result.model).toBeNull();
      expect(result.final.phase).toBe("waiting");
      expect(result.final.waitingOn).toEqual(["kai"]);
    }),
  );

  it.effect("checks relayed against the outside waits the row logged", () =>
    Effect.gen(function* () {
      const result = yield* replayStatusWith(
        [
          { ...WAITING_ON_KAI, relayed: [{ wait: "x2", messageId: "q-1" }] },
          { ...WAITING_ON_KAI, relayed: [{ wait: "x1", messageId: "q-1" }] },
        ],
        { externalWaits: [{ handle: "x1", ...SAM_WAIT }] },
      );

      expect(result.answer).toMatchObject({
        _tag: "Answered",
        firstProblems: ["relayed lists a wait that isn't one of the outside waits"],
        problems: [],
        repaired: true,
        valid: true,
      });
      expect(result.final).toEqual({ phase: "waiting", waitingOn: ["kai"], waitingOnRoom: false });
    }),
  );
});
