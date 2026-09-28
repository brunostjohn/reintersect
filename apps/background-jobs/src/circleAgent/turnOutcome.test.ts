import type { JSONContent } from "@tiptap/core";
import type { CircleAgentChoice as Choice } from "./outcomeTools";
import type {
  CircleAgentOutcomeContext,
  CircleAgentOutcomeTurn,
  CircleAgentTurnResult,
  CircleAgentWritesService,
} from "./turnOutcomeTypes";
import type { CircleAgentActionRecord } from "./turnTypes";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Exit, Layer, Option, Ref } from "effect";
import { AddJobError } from "#exports/errors/index";
import {
  FAILED_REPLY,
  HANDOFF_ACKNOWLEDGEMENT,
  OUT_OF_TIME_LINE,
  PAUSED_REPLY,
  RUN_ACKNOWLEDGEMENT_FALLBACK,
} from "./copy";
import { CircleAgentChoice } from "./outcomeTools";
import { carryOutTurn } from "./turnOutcome";
import { CircleAgentTurnEnding, CircleAgentWrites } from "./turnOutcomeTypes";
import {
  AgentDecisionRunMissingError,
  AgentRunModelUnavailableError,
  AgentWriteAccessLostError,
} from "./writeTypes";

const RUN_CONVERSATION_ID = "run_conversation_1";
const DECISION_RUN_ID = "decision_run_1";
const REQUEST = "Draft the incident timeline from this thread";
const ANSWER = "Theo owns the rollback plan.";
const REPORT_LINE = "Made a change in Linear.";
const NO_MODEL_TEXT =
  "I can't reply until Maya connects a model in Settings. Mention me again after that.";
const STALE_MODEL_TEXT =
  "I can't reply until Maya signs in to their model again in Settings. Mention me again after that.";

type Trigger = CircleAgentOutcomeTurn["trigger"];

type WriteCall =
  | { readonly method: "postReply"; readonly content: JSONContent }
  | { readonly method: "startRun"; readonly brief: string }
  | { readonly method: "startDecision" };

type WriteError<K extends keyof CircleAgentWritesService> = Effect.Effect.Error<
  ReturnType<CircleAgentWritesService[K]>
>;

interface WriteFailures {
  readonly postReply?: WriteError<"postReply">;
  readonly startRun?: WriteError<"startRun">;
  readonly startDecision?: WriteError<"startDecision">;
}

const failWith = <E>(error: E | undefined) =>
  Option.match(Option.fromNullable(error), {
    onNone: () => Effect.void,
    onSome: Effect.fail,
  });

const writesStub = (calls: Ref.Ref<ReadonlyArray<WriteCall>>, failures: WriteFailures) =>
  Layer.succeed(CircleAgentWrites, {
    postReply: ({ content }) =>
      Ref.update(calls, Array.append<WriteCall>({ method: "postReply", content })).pipe(
        Effect.andThen(failWith(failures.postReply)),
      ),
    startRun: ({ brief }) =>
      Ref.update(calls, Array.append<WriteCall>({ method: "startRun", brief })).pipe(
        Effect.andThen(failWith(failures.startRun)),
      ),
    startDecision: () =>
      Ref.update(calls, Array.append<WriteCall>({ method: "startDecision" })).pipe(
        Effect.andThen(failWith(failures.startDecision)),
        Effect.as(DECISION_RUN_ID),
      ),
  });

const prismaStub = Layer.succeed(PrismaService, {
  agentMemory: { findFirst: () => Effect.succeed(null) },
} as never);

const turnFor = (trigger: Trigger): CircleAgentOutcomeTurn => ({
  agentReplyId: "agent_reply_1",
  decisionRunId: "own_decision_run_1",
  postId: "post_1",
  resultDecisionId: "decision_1",
  runConversationId: RUN_CONVERSATION_ID,
  sourceReplyId: "reply_1",
  threadRootId: null,
  trigger,
});

const contextFor = (decisions: boolean): CircleAgentOutcomeContext => ({
  member: { memberId: "member_1", userId: "user_1", orgId: "org_1", name: "Maya" },
  conversation: {
    postId: "post_1",
    title: "Billing migration",
    circle: { id: "circle_1", name: "Billing", slug: "billing" },
  },
  source: { replyId: Option.some("reply_1"), text: REQUEST },
  capabilities: { memory: true, memoryExtras: false, decisions },
});

const changeAction: CircleAgentActionRecord = {
  id: "action_1",
  kind: "connection",
  effect: "write",
  toolkit: Option.some("linear"),
  toolName: "LINEAR_CREATE_ISSUE",
  status: "succeeded",
  targetUrl: Option.none(),
  targetRef: Option.none(),
  failureCategory: Option.none(),
  createdAt: new Date(0),
  completedAt: Option.none(),
};

const readAction: CircleAgentActionRecord = { ...changeAction, id: "action_0", effect: "read" };

interface RunOptions {
  readonly ending: CircleAgentTurnEnding;
  readonly trigger?: Trigger;
  readonly changed?: boolean;
  readonly decisions?: boolean;
  readonly failures?: WriteFailures;
}

const nodeText = (node: JSONContent): string =>
  node.type === "text"
    ? (node.text ?? "")
    : Array.join(Array.map(node.content ?? [], nodeText), "") || String(node.attrs?.text ?? "");

const summarize = (content: JSONContent) => ({
  texts: Array.filterMap(content.content ?? [], (node) =>
    node.type === "agentBlock" ? Option.none() : Option.some(nodeText(node)),
  ),
  block: Option.getOrNull(
    Array.findFirst(content.content ?? [], (node) => node.type === "agentBlock").pipe(
      Option.map((node) => node.attrs),
    ),
  ),
});

const carryOut = ({
  ending,
  trigger = "explicit",
  changed = false,
  decisions = true,
  failures = {},
}: RunOptions) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<WriteCall>>([]);

    const exit = yield* carryOutTurn({
      turn: turnFor(trigger),
      context: contextFor(decisions),
      ending,
      actions: changed ? [readAction, changeAction] : [readAction],
    }).pipe(Effect.provide(Layer.merge(writesStub(calls, failures), prismaStub)), Effect.exit);
    const recorded = yield* Ref.get(calls);
    const posted = Array.findFirst(recorded, (call) =>
      call.method === "postReply" ? Option.some(call.content) : Option.none(),
    );

    return {
      exit,
      methods: Array.map(recorded, ({ method }) => method),
      briefs: Array.filterMap(recorded, (call) =>
        call.method === "startRun" ? Option.some(call.brief) : Option.none(),
      ),
      posted: Option.map(posted, summarize),
      content: posted,
    };
  });

interface Expected {
  readonly outcome: CircleAgentTurnResult["outcome"];
  readonly failureReason?: CircleAgentTurnResult["failureReason"];
  readonly methods: ReadonlyArray<WriteCall["method"]>;
  readonly posted?: { readonly texts: ReadonlyArray<string>; readonly block: unknown };
}

const expectTurn = (options: RunOptions, expected: Expected) =>
  carryOut(options).pipe(
    Effect.tap((run) =>
      Effect.sync(() => {
        expect(run.exit).toEqual(
          Exit.succeed({
            outcome: expected.outcome,
            failureReason: expected.failureReason ?? Option.none(),
          }),
        );
        expect(run.methods).toEqual(expected.methods);
        expect(Option.getOrNull(run.posted)).toEqual(expected.posted ?? null);
      }),
    ),
  );

const runBlock = { kind: "run", id: RUN_CONVERSATION_ID };
const decisionBlock = { kind: "decision", id: DECISION_RUN_ID };
const reply = (choice: Choice) => CircleAgentTurnEnding.Chose({ choice });

describe("carryOutTurn when the model chose", () => {
  it.effect("Reply posts the message", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.Reply({ message: ANSWER })) },
      { outcome: "answer", methods: ["postReply"], posted: { texts: [ANSWER], block: null } },
    ),
  );

  it.effect("Reply after a change posts the message and then the report", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.Reply({ message: ANSWER })), changed: true },
      {
        outcome: "answer",
        methods: ["postReply"],
        posted: { texts: [ANSWER, REPORT_LINE], block: null },
      },
    ),
  );

  it.effect("StartRun starts the run, then posts the acknowledgement and the run block", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(
          CircleAgentChoice.StartRun({ acknowledgement: "Starting a run.", brief: "Do the work" }),
        ),
      });

      expect(run.exit).toEqual(Exit.succeed({ outcome: "run", failureReason: Option.none() }));
      expect(run.methods).toEqual(["startRun", "postReply"]);
      expect(run.briefs).toEqual(["Do the work"]);
      expect(Option.getOrNull(run.posted)).toEqual({ texts: ["Starting a run."], block: runBlock });
    }),
  );

  it.effect(
    "StartRun after a change puts the report between the acknowledgement and the block",
    () =>
      expectTurn(
        {
          ending: reply(
            CircleAgentChoice.StartRun({
              acknowledgement: "Starting a run.",
              brief: "Do the work",
            }),
          ),
          changed: true,
        },
        {
          outcome: "run",
          methods: ["startRun", "postReply"],
          posted: { texts: ["Starting a run.", REPORT_LINE], block: runBlock },
        },
      ),
  );

  it.effect("StartRun with a blank acknowledgement uses the fallback", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartRun({ acknowledgement: "   ", brief: "Do the work" })),
      },
      {
        outcome: "run",
        methods: ["startRun", "postReply"],
        posted: { texts: [RUN_ACKNOWLEDGEMENT_FALLBACK], block: runBlock },
      },
    ),
  );

  it.effect.each(["no_model", "credentials_missing"] as const)(
    "StartRun without a connected model (%s) posts the no-model reply",
    (reason) =>
      expectTurn(
        {
          ending: reply(
            CircleAgentChoice.StartRun({ acknowledgement: "Starting.", brief: "Work" }),
          ),
          failures: {
            startRun: new AgentRunModelUnavailableError({ memberId: "member_1", reason }),
          },
        },
        {
          outcome: "no_model",
          methods: ["startRun", "postReply"],
          posted: { texts: [NO_MODEL_TEXT], block: null },
        },
      ),
  );

  it.effect.each(["model_not_available", "reasoning_effort_unsupported"] as const)(
    "StartRun whose run model cannot be used (%s) posts the failure line on a mention",
    (reason) =>
      expectTurn(
        {
          ending: reply(
            CircleAgentChoice.StartRun({ acknowledgement: "Starting.", brief: "Work" }),
          ),
          failures: {
            startRun: new AgentRunModelUnavailableError({ memberId: "member_1", reason }),
          },
        },
        {
          outcome: "failed",
          failureReason: Option.some("write_failed"),
          methods: ["startRun", "postReply"],
          posted: { texts: [FAILED_REPLY], block: null },
        },
      ),
  );

  it.effect("a handoff whose run model cannot be used never posts the sign-in reply", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: CircleAgentTurnEnding.Exhausted(),
        failures: {
          startRun: new AgentRunModelUnavailableError({
            memberId: "member_1",
            reason: "model_not_available",
          }),
        },
      });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "failed", failureReason: Option.some("write_failed") }),
      );
      expect(Option.getOrNull(run.posted)).toEqual({ texts: [FAILED_REPLY], block: null });
      expect(JSON.stringify(Option.getOrNull(run.content))).not.toContain(STALE_MODEL_TEXT);
    }),
  );

  it.effect("StartRun whose run model cannot be used posts nothing on a follow-up", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartRun({ acknowledgement: "Starting.", brief: "Work" })),
        trigger: "implicit",
        failures: {
          startRun: new AgentRunModelUnavailableError({
            memberId: "member_1",
            reason: "model_not_available",
          }),
        },
      },
      {
        outcome: "failed",
        failureReason: Option.some("write_failed"),
        methods: ["startRun"],
      },
    ),
  );

  it.effect("StartRun whose run model cannot be used reports the change on a follow-up", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartRun({ acknowledgement: "Starting.", brief: "Work" })),
        trigger: "implicit",
        changed: true,
        failures: {
          startRun: new AgentRunModelUnavailableError({
            memberId: "member_1",
            reason: "model_not_available",
          }),
        },
      },
      {
        outcome: "failed",
        failureReason: Option.some("write_failed"),
        methods: ["startRun", "postReply"],
        posted: { texts: [REPORT_LINE], block: null },
      },
    ),
  );

  it.effect("StartRun without a usable model after a change adds the report", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartRun({ acknowledgement: "Starting.", brief: "Work" })),
        changed: true,
        failures: {
          startRun: new AgentRunModelUnavailableError({ memberId: "member_1", reason: "no_model" }),
        },
      },
      {
        outcome: "no_model",
        methods: ["startRun", "postReply"],
        posted: { texts: [NO_MODEL_TEXT, REPORT_LINE], block: null },
      },
    ),
  );

  it.effect("StartDecision starts the decision, then posts a reply that is only its block", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({ ending: reply(CircleAgentChoice.StartDecision()) });

      expect(run.exit).toEqual(Exit.succeed({ outcome: "decision", failureReason: Option.none() }));
      expect(run.methods).toEqual(["startDecision", "postReply"]);
      expect(Option.getOrNull(run.content)).toEqual({
        type: "doc",
        content: [{ type: "agentBlock", attrs: decisionBlock }],
      });
    }),
  );

  it.effect("StartDecision after a change posts the report and then the block", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.StartDecision()), changed: true },
      {
        outcome: "decision",
        methods: ["startDecision", "postReply"],
        posted: { texts: [REPORT_LINE], block: decisionBlock },
      },
    ),
  );

  it.effect("StayQuiet on a follow-up posts nothing", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.StayQuiet()), trigger: "implicit" },
      { outcome: "quiet", methods: [] },
    ),
  );

  it.effect("StayQuiet on a follow-up after a change posts the report", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.StayQuiet()), trigger: "implicit", changed: true },
      { outcome: "report", methods: ["postReply"], posted: { texts: [REPORT_LINE], block: null } },
    ),
  );
});

describe("carryOutTurn when the model chose something it was not offered", () => {
  it.effect("StartDecision without decisions on a mention hands off to a run", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.StartDecision()), decisions: false },
      {
        outcome: "handoff",
        failureReason: Option.some("invalid_outcome"),
        methods: ["startRun", "postReply"],
        posted: { texts: [HANDOFF_ACKNOWLEDGEMENT], block: runBlock },
      },
    ),
  );

  it.effect("StartDecision without decisions on a follow-up stays quiet", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.StartDecision()), decisions: false, trigger: "implicit" },
      { outcome: "quiet", failureReason: Option.some("invalid_outcome"), methods: [] },
    ),
  );

  it.effect("StartDecision without decisions after a change reports without a run", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.StartDecision()), decisions: false, changed: true },
      {
        outcome: "report",
        failureReason: Option.some("invalid_outcome"),
        methods: ["postReply"],
        posted: { texts: [OUT_OF_TIME_LINE, REPORT_LINE], block: null },
      },
    ),
  );

  it.effect("StayQuiet on a mention hands off to a run with the request as the brief", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({ ending: reply(CircleAgentChoice.StayQuiet()) });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "handoff", failureReason: Option.some("invalid_outcome") }),
      );
      expect(run.methods).toEqual(["startRun", "postReply"]);
      expect(run.briefs).toEqual([REQUEST]);
    }),
  );
});

describe.each(["Exhausted", "Silent"] as const)("carryOutTurn when the loop was %s", (tag) => {
  const ending = CircleAgentTurnEnding[tag]();

  it.effect("on a mention hands off to a run with the request as the brief", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({ ending });

      expect(run.exit).toEqual(Exit.succeed({ outcome: "handoff", failureReason: Option.none() }));
      expect(run.methods).toEqual(["startRun", "postReply"]);
      expect(run.briefs).toEqual([REQUEST]);
      expect(Option.getOrNull(run.posted)).toEqual({
        texts: [HANDOFF_ACKNOWLEDGEMENT],
        block: runBlock,
      });
    }),
  );

  it.effect("on a mention after a change reports and starts no run", () =>
    expectTurn(
      { ending, changed: true },
      {
        outcome: "report",
        methods: ["postReply"],
        posted: { texts: [OUT_OF_TIME_LINE, REPORT_LINE], block: null },
      },
    ),
  );

  it.effect("on a follow-up posts nothing", () =>
    expectTurn({ ending, trigger: "implicit" }, { outcome: "quiet", methods: [] }),
  );

  it.effect("on a follow-up after a change reports", () =>
    expectTurn(
      { ending, trigger: "implicit", changed: true },
      {
        outcome: "report",
        methods: ["postReply"],
        posted: { texts: [OUT_OF_TIME_LINE, REPORT_LINE], block: null },
      },
    ),
  );
});

describe.each(["model_failed", "model_timeout"] as const)(
  "carryOutTurn when the model failed with %s",
  (reason) => {
    const ending = CircleAgentTurnEnding.ModelFailed({ reason });
    const failureReason = Option.some(reason);

    it.effect("on a mention posts the failure reply", () =>
      expectTurn(
        { ending },
        {
          outcome: "failed",
          failureReason,
          methods: ["postReply"],
          posted: { texts: [FAILED_REPLY], block: null },
        },
      ),
    );

    it.effect("on a mention after a change posts the report", () =>
      expectTurn(
        { ending, changed: true },
        {
          outcome: "report",
          failureReason,
          methods: ["postReply"],
          posted: { texts: [REPORT_LINE], block: null },
        },
      ),
    );

    it.effect("on a follow-up posts nothing", () =>
      expectTurn(
        { ending, trigger: "implicit" },
        { outcome: "failed", failureReason, methods: [] },
      ),
    );

    it.effect("on a follow-up after a change posts the report", () =>
      expectTurn(
        { ending, trigger: "implicit", changed: true },
        {
          outcome: "report",
          failureReason,
          methods: ["postReply"],
          posted: { texts: [REPORT_LINE], block: null },
        },
      ),
    );
  },
);

describe("carryOutTurn when no model is available", () => {
  it.effect.each([
    ["none", NO_MODEL_TEXT],
    ["stale", STALE_MODEL_TEXT],
  ] as const)("on a mention posts the %s model reply", ([reason, text]) =>
    expectTurn(
      { ending: CircleAgentTurnEnding.ModelUnavailable({ reason }) },
      { outcome: "no_model", methods: ["postReply"], posted: { texts: [text], block: null } },
    ),
  );

  it.effect("on a mention with a change recorded behaves as without one", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.ModelUnavailable({ reason: "none" }), changed: true },
      {
        outcome: "no_model",
        methods: ["postReply"],
        posted: { texts: [NO_MODEL_TEXT], block: null },
      },
    ),
  );

  it.effect("on a follow-up posts nothing", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.ModelUnavailable({ reason: "none" }), trigger: "implicit" },
      { outcome: "no_model", methods: [] },
    ),
  );
});

describe("carryOutTurn when agents are paused", () => {
  const failureReason = Option.some("agents_paused" as const);

  it.effect("on a mention posts the paused reply", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.Paused() },
      {
        outcome: "failed",
        failureReason,
        methods: ["postReply"],
        posted: { texts: [PAUSED_REPLY], block: null },
      },
    ),
  );

  it.effect("on a mention with a change recorded behaves as without one", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.Paused(), changed: true },
      {
        outcome: "failed",
        failureReason,
        methods: ["postReply"],
        posted: { texts: [PAUSED_REPLY], block: null },
      },
    ),
  );

  it.effect("on a follow-up posts nothing", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.Paused(), trigger: "implicit" },
      { outcome: "failed", failureReason, methods: [] },
    ),
  );
});

describe("carryOutTurn when recovering a turn", () => {
  it.effect.each(["explicit", "implicit"] as const)(
    "after a change reports on a %s turn",
    (trigger) =>
      expectTurn(
        { ending: CircleAgentTurnEnding.Recovered(), trigger, changed: true },
        {
          outcome: "report",
          methods: ["postReply"],
          posted: { texts: [OUT_OF_TIME_LINE, REPORT_LINE], block: null },
        },
      ),
  );

  it.effect("without a change posts nothing and records an invalid outcome", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.Recovered() },
      { outcome: "failed", failureReason: Option.some("invalid_outcome"), methods: [] },
    ),
  );
});

describe("carryOutTurn when a write fails", () => {
  const accessLost = new AgentWriteAccessLostError({ postId: "post_1", memberId: "member_1" });

  it.effect("records lost access when the reply cannot be posted", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.Reply({ message: ANSWER })),
        failures: { postReply: accessLost },
      },
      {
        outcome: "failed",
        failureReason: Option.some("access_lost"),
        methods: ["postReply"],
        posted: { texts: [ANSWER], block: null },
      },
    ),
  );

  it.effect("records lost access after starting a run", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartRun({ acknowledgement: "Starting.", brief: "Work" })),
        failures: { postReply: accessLost },
      },
      {
        outcome: "failed",
        failureReason: Option.some("access_lost"),
        methods: ["startRun", "postReply"],
        posted: { texts: ["Starting."], block: runBlock },
      },
    ),
  );

  it.effect("lets an unexpected reply failure escape", () =>
    Effect.gen(function* () {
      const error = new AddJobError({ jobId: "reply-follow-ups", originalError: Option.none() });
      const run = yield* carryOut({
        ending: reply(CircleAgentChoice.Reply({ message: ANSWER })),
        failures: { postReply: error },
      });

      expect(run.exit).toEqual(Exit.fail(error));
    }),
  );

  it.effect("lets an unexpected decision failure escape without posting", () =>
    Effect.gen(function* () {
      const error = new AgentDecisionRunMissingError({ postId: "post_1" });
      const run = yield* carryOut({
        ending: reply(CircleAgentChoice.StartDecision()),
        failures: { startDecision: error },
      });

      expect(run.exit).toEqual(Exit.fail(error));
      expect(run.methods).toEqual(["startDecision"]);
    }),
  );
});
