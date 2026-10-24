import type { ConversationType } from "@reintersect/database";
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
import { Audience } from "#ai/tools/audience";
import { PrivateReplyRecipientUnavailableError, ReplyDelivery } from "#circleAgent/dmReach/index";
import { AddJobError } from "#exports/errors/index";
import { AgentCallNotScheduledError } from "./callTypes";
import {
  CALL_NOT_SCHEDULED_REPLY,
  CHAT_HANDOFF_LINE,
  CHAT_POINTER_LINE,
  CHAT_REQUESTED_LINE,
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
  AgentRunAgentUnavailableError,
  type AgentRunAgentUnavailableReason,
  AgentRunModelUnavailableError,
  AgentWriteAccessLostError,
} from "./writeTypes";

const RUN_CONVERSATION_ID = "run_conversation_1";
const CHAT_CONVERSATION_ID = "chat_conversation_1";
const MOVED_CHAT_ID = "chat_conversation_0";
const THREAD_ROOT_ID = "thread_root_1";
const THREAD_BRIEF = "Maya and Theo are picking the EU freeze window.";
const CALL_ID = "ck0callstagedforatest01";
const CALL_URL = `http://localhost:5173/circles/billing/conversation/post_1/call/${CALL_ID}`;
const STAGED_CALL = {
  callId: CALL_ID,
  title: null,
  scheduledFor: Date.parse("2026-09-30T14:00:00.000Z"),
  durationMinutes: 30,
  timeZone: "Europe/Dublin",
  invitees: [{ participantId: "ck0participantforatest1", memberId: "member_2" }],
  inviteEmails: [],
};
const SCHEDULED_TEXT = "Scheduled for Wednesday 30 September at 15:00 Irish time with Theo.";
const DECISION_RUN_ID = "decision_run_1";
const REQUEST = "Draft the incident timeline from this thread";
const ANSWER = "Theo owns the rollback plan.";
const REPORT_LINE = "Made a change in Linear.";
const NO_MODEL_TEXT =
  "I can't reply until Maya connects a model in Settings. Mention me again after that.";
const STALE_MODEL_TEXT =
  "I can't reply until Maya signs in to their model again in Settings. Mention me again after that.";
const AGENT_UNAVAILABLE_TEXTS = [
  [
    "claudeCode",
    "not_enabled",
    "I can't start a Claude Code run because Claude Code isn't available in this workspace yet.",
  ],
  [
    "claudeCode",
    "not_connected",
    "I can't start a Claude Code run until Maya connects Claude Code in Settings. Mention me again after that.",
  ],
  [
    "codex",
    "signed_out",
    "I can't start a Codex run until Maya signs in to Codex again in Settings. Mention me again after that.",
  ],
  [
    "codex",
    "model_unavailable",
    "I can't start a Codex run because no Codex model is available to Maya right now. Check the connection in Settings, then mention me again.",
  ],
] as const;

type Trigger = CircleAgentOutcomeTurn["trigger"];

type WriteCall =
  | {
      readonly method: "postReply";
      readonly content: JSONContent;
      readonly excludedMentionIds: ReadonlyArray<string>;
    }
  | {
      readonly method: "deliverPrivately";
      readonly document: JSONContent;
      readonly message: string;
    }
  | { readonly method: "startRun"; readonly brief: string; readonly agent: ConversationType }
  | { readonly method: "startDecision" }
  | { readonly method: "react"; readonly key: string }
  | {
      readonly method: "startChat";
      readonly threadRootId: string;
      readonly brief: string;
      readonly request: string;
      readonly answer: string;
    }
  | { readonly method: "scheduleCall"; readonly callId: string };

type WriteError<K extends keyof CircleAgentWritesService> = Effect.Effect.Error<
  ReturnType<CircleAgentWritesService[K]>
>;

interface WriteFailures {
  readonly postReply?: WriteError<"postReply">;
  readonly startRun?: WriteError<"startRun">;
  readonly startDecision?: WriteError<"startDecision">;
  readonly react?: WriteError<"react">;
  readonly startChat?: WriteError<"startChat">;
  readonly scheduleCall?: WriteError<"scheduleCall">;
  readonly deliverPrivately?: WriteError<"deliverPrivately">;
}

const POINTER_TEXT = "I sent you what I found, Maya.";

const POINTER = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: POINTER_TEXT }] }],
};

const failWith = <E>(error: E | undefined) =>
  Option.match(Option.fromNullable(error), {
    onNone: () => Effect.void,
    onSome: Effect.fail,
  });

interface WritesStubOptions {
  readonly calls: Ref.Ref<ReadonlyArray<WriteCall>>;
  readonly failures: WriteFailures;
  readonly delivery: ReplyDelivery;
}

const writesStub = ({ calls, failures, delivery }: WritesStubOptions) =>
  Layer.succeed(CircleAgentWrites, {
    postReply: ({ content, excludedMentionIds = [] }) =>
      Ref.update(
        calls,
        Array.append<WriteCall>({ method: "postReply", content, excludedMentionIds }),
      ).pipe(Effect.andThen(failWith(failures.postReply))),
    startRun: ({ brief, agent }) =>
      Ref.update(calls, Array.append<WriteCall>({ method: "startRun", brief, agent })).pipe(
        Effect.andThen(failWith(failures.startRun)),
      ),
    startDecision: () =>
      Ref.update(calls, Array.append<WriteCall>({ method: "startDecision" })).pipe(
        Effect.andThen(failWith(failures.startDecision)),
        Effect.as(DECISION_RUN_ID),
      ),
    react: ({ key }) =>
      Ref.update(calls, Array.append<WriteCall>({ method: "react", key })).pipe(
        Effect.andThen(failWith(failures.react)),
      ),
    startChat: ({ threadRootId, brief, request, answer }) =>
      Ref.update(
        calls,
        Array.append<WriteCall>({ method: "startChat", threadRootId, brief, request, answer }),
      ).pipe(Effect.andThen(failWith(failures.startChat))),
    scheduleCall: ({ call }) =>
      Ref.update(
        calls,
        Array.append<WriteCall>({ method: "scheduleCall", callId: call.callId }),
      ).pipe(Effect.andThen(failWith(failures.scheduleCall)), Effect.as(CALL_URL)),
    fileRequest: () => Effect.succeed(Option.none()),
    replyDelivery: () => Effect.succeed(delivery),
    deliverPrivately: ({ document, message }) =>
      Ref.update(
        calls,
        Array.append<WriteCall>({ method: "deliverPrivately", document, message }),
      ).pipe(Effect.andThen(failWith(failures.deliverPrivately)), Effect.as(POINTER)),
  });

const prismaStub = Layer.succeed(PrismaService, {
  agentMemory: { findFirst: () => Effect.succeed(null) },
} as never);

const turnFor = (trigger: Trigger, threadRootId: string | null): CircleAgentOutcomeTurn => ({
  id: "turn_1",
  agentReplyId: "agent_reply_1",
  decisionRunId: "own_decision_run_1",
  postId: "post_1",
  resultDecisionId: "decision_1",
  runConversationId: RUN_CONVERSATION_ID,
  chatConversationId: CHAT_CONVERSATION_ID,
  sourceReplyId: "reply_1",
  threadRootId,
  trigger,
});

const MAYA = {
  memberId: "member_1",
  userId: "user_1",
  orgId: "org_1",
  name: "Maya",
  timeZone: null,
};

const contextFor = (decisions: boolean, request: string): CircleAgentOutcomeContext => ({
  member: MAYA,
  speaker: Option.some(MAYA),
  reader: { memberId: MAYA.memberId, userId: MAYA.userId, orgId: MAYA.orgId },
  audience: Audience.Circle({
    circleId: "circle_1",
    allowedCircleIds: ["circle_1"],
    sourcePostId: "post_1",
    sourceReplyId: Option.some("reply_1"),
  }),
  conversation: {
    postId: "post_1",
    title: "Billing migration",
    circle: {
      id: "circle_1",
      name: "Billing",
      slug: "billing",
      visibility: "private",
      external: false,
    },
  },
  source: { replyId: Option.some("reply_1"), text: request },
  capabilities: { memory: true, memoryExtras: false, decisions, pin: false },
  threadBrief: THREAD_BRIEF,
  emoji: { cap: 2, usable: [], legend: "" },
  roster: { members: [{ memberId: "member_theo", name: "Theo" }], overflow: 0 },
  run: Option.none(),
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
  readonly threadRootId?: string | null;
  readonly changed?: boolean;
  readonly decisions?: boolean;
  readonly failures?: WriteFailures;
  readonly request?: string;
  readonly delivery?: ReplyDelivery;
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
  threadRootId = THREAD_ROOT_ID,
  changed = false,
  decisions = true,
  failures = {},
  request = REQUEST,
  delivery = ReplyDelivery.Public(),
}: RunOptions) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<WriteCall>>([]);

    const exit = yield* carryOutTurn({
      turn: turnFor(trigger, threadRootId),
      context: contextFor(decisions, request),
      ending,
      actions: changed ? [readAction, changeAction] : [readAction],
      memberSubscription: true,
    }).pipe(
      Effect.provide(Layer.merge(writesStub({ calls, failures, delivery }), prismaStub)),
      Effect.exit,
    );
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
      agents: Array.filterMap(recorded, (call) =>
        call.method === "startRun" ? Option.some(call.agent) : Option.none(),
      ),
      calls: recorded,
      posted: Option.map(posted, summarize),
      content: posted,
    };
  });

interface Expected {
  readonly outcome: CircleAgentTurnResult["outcome"];
  readonly failureReason?: CircleAgentTurnResult["failureReason"];
  readonly run?: CircleAgentTurnResult["run"];
  readonly methods: ReadonlyArray<WriteCall["method"]>;
  readonly posted?: { readonly texts: ReadonlyArray<string>; readonly block: unknown };
}

const ranOn = (agent: ConversationType) =>
  Option.some({ agent, unavailable: Option.none<AgentRunAgentUnavailableReason>() });

const expectTurn = (options: RunOptions, expected: Expected) =>
  carryOut(options).pipe(
    Effect.tap((run) =>
      Effect.sync(() => {
        expect(run.exit).toEqual(
          Exit.succeed({
            outcome: expected.outcome,
            failureReason: expected.failureReason ?? Option.none(),
            run: expected.run ?? Option.none(),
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

const referenceBlocks = (content: Option.Option<JSONContent>) =>
  Option.match(content, {
    onNone: () => [],
    onSome: (document) =>
      Array.filter(document.content ?? [], (node) => node.type === "referenceBlock"),
  });

describe("carryOutTurn when the model staged a call", () => {
  it.effect("schedules the call, then posts the message with the call card under it", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(
          CircleAgentChoice.ScheduleCall({ message: SCHEDULED_TEXT, call: STAGED_CALL }),
        ),
      });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "call", failureReason: Option.none(), run: Option.none() }),
      );
      expect(run.methods).toEqual(["scheduleCall", "postReply"]);
      expect(Option.getOrNull(run.posted)?.texts[0]).toBe(SCHEDULED_TEXT);
      expect(referenceBlocks(run.content)).toEqual([
        {
          type: "referenceBlock",
          attrs: expect.objectContaining({
            provider: "reintersect",
            identifier: `call:${CALL_ID}`,
          }),
        },
      ]);
    }),
  );

  it.effect("says it could not schedule the call instead of posting the message", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(
          CircleAgentChoice.ScheduleCall({ message: SCHEDULED_TEXT, call: STAGED_CALL }),
        ),
        failures: {
          scheduleCall: new AgentCallNotScheduledError({ postId: "post_1", callId: CALL_ID }),
        },
      });

      expect(run.exit).toEqual(
        Exit.succeed({
          outcome: "failed",
          failureReason: Option.some("write_failed"),
          run: Option.none(),
        }),
      );
      expect(run.methods).toEqual(["scheduleCall", "postReply"]);
      expect(Option.getOrNull(run.posted)).toEqual({
        texts: [CALL_NOT_SCHEDULED_REPLY],
        block: null,
      });
      expect(referenceBlocks(run.content)).toEqual([]);
    }),
  );

  it.effect("reports a lost circle when the member can no longer reach the conversation", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(
          CircleAgentChoice.ScheduleCall({ message: SCHEDULED_TEXT, call: STAGED_CALL }),
        ),
        failures: {
          scheduleCall: new AgentWriteAccessLostError({ postId: "post_1", memberId: "member_1" }),
        },
      });

      expect(run.exit).toEqual(
        Exit.succeed({
          outcome: "failed",
          failureReason: Option.some("access_lost"),
          run: Option.none(),
        }),
      );
      expect(run.methods).toEqual(["scheduleCall"]);
    }),
  );
});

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
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting a run.",
            brief: "Do the work",
            agent: "reintersect",
          }),
        ),
      });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "run", failureReason: Option.none(), run: ranOn("reintersect") }),
      );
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
              agent: "reintersect",
            }),
          ),
          changed: true,
        },
        {
          outcome: "run",
          run: ranOn("reintersect"),
          methods: ["startRun", "postReply"],
          posted: { texts: ["Starting a run.", REPORT_LINE], block: runBlock },
        },
      ),
  );

  it.effect("StartRun with a blank acknowledgement uses the fallback", () =>
    expectTurn(
      {
        ending: reply(
          CircleAgentChoice.StartRun({
            acknowledgement: "   ",
            brief: "Do the work",
            agent: "reintersect",
          }),
        ),
      },
      {
        outcome: "run",
        run: ranOn("reintersect"),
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
            CircleAgentChoice.StartRun({
              acknowledgement: "Starting.",
              brief: "Work",
              agent: "reintersect",
            }),
          ),
          failures: {
            startRun: new AgentRunModelUnavailableError({ memberId: "member_1", reason }),
          },
        },
        {
          outcome: "no_model",
          run: ranOn("reintersect"),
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
            CircleAgentChoice.StartRun({
              acknowledgement: "Starting.",
              brief: "Work",
              agent: "reintersect",
            }),
          ),
          failures: {
            startRun: new AgentRunModelUnavailableError({ memberId: "member_1", reason }),
          },
        },
        {
          outcome: "failed",
          failureReason: Option.some("write_failed"),
          run: ranOn("reintersect"),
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
        Exit.succeed({
          outcome: "failed",
          failureReason: Option.some("write_failed"),
          run: ranOn("reintersect"),
        }),
      );
      expect(Option.getOrNull(run.posted)).toEqual({ texts: [FAILED_REPLY], block: null });
      expect(JSON.stringify(Option.getOrNull(run.content))).not.toContain(STALE_MODEL_TEXT);
    }),
  );

  it.effect("StartRun whose run model cannot be used posts nothing on a follow-up", () =>
    expectTurn(
      {
        ending: reply(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting.",
            brief: "Work",
            agent: "reintersect",
          }),
        ),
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
        run: ranOn("reintersect"),
        methods: ["startRun"],
      },
    ),
  );

  it.effect("StartRun whose run model cannot be used reports the change on a follow-up", () =>
    expectTurn(
      {
        ending: reply(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting.",
            brief: "Work",
            agent: "reintersect",
          }),
        ),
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
        run: ranOn("reintersect"),
        methods: ["startRun", "postReply"],
        posted: { texts: [REPORT_LINE], block: null },
      },
    ),
  );

  it.effect("StartRun without a usable model after a change adds the report", () =>
    expectTurn(
      {
        ending: reply(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting.",
            brief: "Work",
            agent: "reintersect",
          }),
        ),
        changed: true,
        failures: {
          startRun: new AgentRunModelUnavailableError({ memberId: "member_1", reason: "no_model" }),
        },
      },
      {
        outcome: "no_model",
        run: ranOn("reintersect"),
        methods: ["startRun", "postReply"],
        posted: { texts: [NO_MODEL_TEXT, REPORT_LINE], block: null },
      },
    ),
  );

  it.effect.each(["claudeCode", "codex"] as const)(
    "StartRun hands the %s agent the member named to the run",
    (agent) =>
      Effect.gen(function* () {
        const run = yield* carryOut({
          ending: reply(
            CircleAgentChoice.StartRun({
              acknowledgement: "Starting a run.",
              brief: "Work",
              agent,
            }),
          ),
        });

        expect(run.exit).toEqual(
          Exit.succeed({ outcome: "run", failureReason: Option.none(), run: ranOn(agent) }),
        );
        expect(run.agents).toEqual([agent]);
        expect(Option.getOrNull(run.posted)).toEqual({
          texts: ["Starting a run."],
          block: runBlock,
        });
      }),
  );

  it.effect.each(AGENT_UNAVAILABLE_TEXTS)(
    "StartRun for %s when %s posts why instead of a run",
    ([agent, reason, text]) =>
      Effect.gen(function* () {
        const run = yield* carryOut({
          ending: reply(
            CircleAgentChoice.StartRun({ acknowledgement: "Starting.", brief: "Work", agent }),
          ),
          failures: {
            startRun: new AgentRunAgentUnavailableError({ memberId: "member_1", agent, reason }),
          },
        });

        expect(run.exit).toEqual(
          Exit.succeed({
            outcome: "no_model",
            failureReason: Option.some("agent_unavailable"),
            run: Option.some({ agent, unavailable: Option.some(reason) }),
          }),
        );
        expect(run.methods).toEqual(["startRun", "postReply"]);
        expect(run.agents).toEqual([agent]);
        expect(Option.getOrNull(run.posted)).toEqual({ texts: [text], block: null });
      }),
  );

  it.effect("StartRun for an unusable agent on a follow-up after a change adds the report", () =>
    expectTurn(
      {
        ending: reply(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting.",
            brief: "Work",
            agent: "claudeCode",
          }),
        ),
        trigger: "implicit",
        changed: true,
        failures: {
          startRun: new AgentRunAgentUnavailableError({
            memberId: "member_1",
            agent: "claudeCode",
            reason: "not_connected",
          }),
        },
      },
      {
        outcome: "no_model",
        failureReason: Option.some("agent_unavailable"),
        run: Option.some({ agent: "claudeCode", unavailable: Option.some("not_connected") }),
        methods: ["startRun", "postReply"],
        posted: { texts: [AGENT_UNAVAILABLE_TEXTS[1][2], REPORT_LINE], block: null },
      },
    ),
  );

  it.effect("StartDecision starts the decision, then posts a reply that is only its block", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({ ending: reply(CircleAgentChoice.StartDecision()) });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "decision", failureReason: Option.none(), run: Option.none() }),
      );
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
        run: ranOn("reintersect"),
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
        Exit.succeed({
          outcome: "handoff",
          failureReason: Option.some("invalid_outcome"),
          run: ranOn("reintersect"),
        }),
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

      expect(run.exit).toEqual(
        Exit.succeed({
          outcome: "handoff",
          failureReason: Option.none(),
          run: ranOn("reintersect"),
        }),
      );
      expect(run.methods).toEqual(["startRun", "postReply"]);
      expect(run.briefs).toEqual([REQUEST]);
      expect(run.agents).toEqual(["reintersect"]);
      expect(Option.getOrNull(run.posted)).toEqual({
        texts: [HANDOFF_ACKNOWLEDGEMENT],
        block: runBlock,
      });
    }),
  );

  it.effect.each([
    ["Have Claude Code fix the retry job", "claudeCode"],
    ["Put claude-code on the retry job", "claudeCode"],
    ["Ask CODEX to fix the retry job", "codex"],
    ["Fix the retry job", "reintersect"],
    ["Should Claude Code or Codex fix the retry job", "reintersect"],
    ["Fix the retry job in the codexes repo", "reintersect"],
  ] as const)("on a mention saying %s hands the run to %s", ([request, agent]) =>
    Effect.gen(function* () {
      const run = yield* carryOut({ ending, request });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "handoff", failureReason: Option.none(), run: ranOn(agent) }),
      );
      expect(run.briefs).toEqual([request]);
      expect(run.agents).toEqual([agent]);
    }),
  );

  it.effect("on a mention naming an agent that cannot be used posts why", () =>
    expectTurn(
      {
        ending,
        request: "Get Codex to fix the retry job",
        failures: {
          startRun: new AgentRunAgentUnavailableError({
            memberId: "member_1",
            agent: "codex",
            reason: "signed_out",
          }),
        },
      },
      {
        outcome: "no_model",
        failureReason: Option.some("agent_unavailable"),
        run: Option.some({ agent: "codex", unavailable: Option.some("signed_out") }),
        methods: ["startRun", "postReply"],
        posted: { texts: [AGENT_UNAVAILABLE_TEXTS[2][2]], block: null },
      },
    ),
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

describe("carryOutTurn when the thread stayed busy", () => {
  const ending = CircleAgentTurnEnding.ThreadBusy();
  const failureReason = Option.some("thread_busy" as const);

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

  it.effect("on a follow-up posts nothing", () =>
    expectTurn({ ending, trigger: "implicit" }, { outcome: "failed", failureReason, methods: [] }),
  );

  it.effect("on a check back posts nothing", () =>
    expectTurn({ ending, trigger: "checkBack" }, { outcome: "failed", failureReason, methods: [] }),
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
        ending: reply(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting.",
            brief: "Work",
            agent: "reintersect",
          }),
        ),
        failures: { postReply: accessLost },
      },
      {
        outcome: "failed",
        failureReason: Option.some("access_lost"),
        run: ranOn("reintersect"),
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

const chatBlock = { kind: "chat", id: CHAT_CONVERSATION_ID };
const pointerBlock = { kind: "chat", id: MOVED_CHAT_ID };
const LONG_ANSWER = "The window opens Monday. Theo owns the rollback. Maya checks the EU list.";

describe("carryOutTurn reply room", () => {
  it.effect("turns a roster mention tag into a mention of that member", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(
          CircleAgentChoice.Reply({
            message: 'Ask <Mention type="person" id="member_theo" /> about the rollback.',
          }),
        ),
      });

      expect(JSON.stringify(Option.getOrNull(run.content))).toContain('"id":"member_theo"');
      expect(JSON.stringify(Option.getOrNull(run.content))).toContain('"type":"mention"');
    }),
  );
});

describe("carryOutTurn reactions", () => {
  it.effect("React reacts to the request and posts nothing", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({ ending: reply(CircleAgentChoice.React({ key: "👍" })) });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "reaction", failureReason: Option.none(), run: Option.none() }),
      );
      expect(run.calls).toEqual([{ method: "react", key: "👍" }]);
    }),
  );

  it.effect("React after a change reacts and then posts the report", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.React({ key: "👍" })), changed: true },
      {
        outcome: "reaction",
        methods: ["react", "postReply"],
        posted: { texts: [REPORT_LINE], block: null },
      },
    ),
  );

  it.effect("React records lost access when the member lost the circle", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.React({ key: "👍" })),
        failures: {
          react: new AgentWriteAccessLostError({ postId: "post_1", memberId: "member_1" }),
        },
      },
      { outcome: "failed", failureReason: Option.some("access_lost"), methods: ["react"] },
    ),
  );
});

describe("carryOutTurn chats", () => {
  it.effect("StartChat moves the answer into the chat and posts the line with the card", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(CircleAgentChoice.StartChat({ message: LONG_ANSWER, origin: "converted" })),
      });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "chat", failureReason: Option.none(), run: Option.none() }),
      );
      expect(run.calls[0]).toEqual({
        method: "startChat",
        threadRootId: THREAD_ROOT_ID,
        brief: THREAD_BRIEF,
        request: REQUEST,
        answer: LONG_ANSWER,
      });
      expect(run.methods).toEqual(["startChat", "postReply"]);
      expect(Option.getOrNull(run.posted)).toEqual({
        texts: [CHAT_HANDOFF_LINE],
        block: chatBlock,
      });
    }),
  );

  it.effect("an asked-for chat posts the plain line instead of the long-thread one", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartChat({ message: LONG_ANSWER, origin: "requested" })),
      },
      {
        outcome: "chat",
        methods: ["startChat", "postReply"],
        posted: { texts: [CHAT_REQUESTED_LINE], block: chatBlock },
      },
    ),
  );

  it.effect("StartChat after a change keeps the report above the card", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartChat({ message: LONG_ANSWER, origin: "converted" })),
        changed: true,
      },
      {
        outcome: "chat",
        methods: ["startChat", "postReply"],
        posted: { texts: [CHAT_HANDOFF_LINE, REPORT_LINE], block: chatBlock },
      },
    ),
  );

  it.effect("StartChat on a check back nudges in place instead of seeding a chat", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartChat({ message: LONG_ANSWER, origin: "converted" })),
        trigger: "checkBack",
      },
      { outcome: "answer", methods: ["postReply"], posted: { texts: [LONG_ANSWER], block: null } },
    ),
  );

  it.effect("StartChat outside a thread answers in place", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartChat({ message: ANSWER, origin: "requested" })),
        threadRootId: null,
      },
      { outcome: "answer", methods: ["postReply"], posted: { texts: [ANSWER], block: null } },
    ),
  );

  it.effect("StartChat without a usable chat model answers in the thread", () =>
    expectTurn(
      {
        ending: reply(CircleAgentChoice.StartChat({ message: ANSWER, origin: "requested" })),
        failures: {
          startChat: new AgentRunModelUnavailableError({
            memberId: "member_1",
            reason: "model_not_available",
          }),
        },
      },
      {
        outcome: "answer",
        methods: ["startChat", "postReply"],
        posted: { texts: [ANSWER], block: null },
      },
    ),
  );

  it.effect("a moved thread answers a mention with the pointer and the same card", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.Moved({ chatId: MOVED_CHAT_ID }) },
      {
        outcome: "pointer",
        methods: ["postReply"],
        posted: { texts: [CHAT_POINTER_LINE], block: pointerBlock },
      },
    ),
  );

  it.effect("a moved thread stays quiet on a follow-up", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.Moved({ chatId: MOVED_CHAT_ID }), trigger: "implicit" },
      { outcome: "quiet", methods: [] },
    ),
  );
});

describe("carryOutTurn check backs", () => {
  it.effect("Reply posts the nudge", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.Reply({ message: ANSWER })), trigger: "checkBack" },
      { outcome: "answer", methods: ["postReply"], posted: { texts: [ANSWER], block: null } },
    ),
  );

  it.effect("StayQuiet posts nothing", () =>
    expectTurn(
      { ending: reply(CircleAgentChoice.StayQuiet()), trigger: "checkBack" },
      { outcome: "quiet", methods: [] },
    ),
  );

  it.effect("running out of steps stays quiet instead of starting a run", () =>
    expectTurn(
      { ending: CircleAgentTurnEnding.Exhausted(), trigger: "checkBack" },
      { outcome: "quiet", methods: [] },
    ),
  );
});

describe("carryOutTurn private delivery", () => {
  const PRIVATE = ReplyDelivery.Private({ outsideMemberIds: ["member_outside"] });

  const delivered = (calls: ReadonlyArray<WriteCall>) =>
    Array.filterMap(calls, (call) =>
      call.method === "deliverPrivately" ? Option.some(summarize(call.document)) : Option.none(),
    );

  const privateMessages = (calls: ReadonlyArray<WriteCall>) =>
    Array.filterMap(calls, (call) =>
      call.method === "deliverPrivately" ? Option.some(call.message) : Option.none(),
    );

  const postedReplies = (calls: ReadonlyArray<WriteCall>) =>
    Array.filterMap(calls, (call) =>
      call.method === "postReply"
        ? Option.some({ ...summarize(call.content), excluded: call.excludedMentionIds })
        : Option.none(),
    );

  it.effect("posts the answer in the thread when every conversation read has joined", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(CircleAgentChoice.Reply({ message: ANSWER })),
        delivery: ReplyDelivery.Public(),
      });

      expect(run.methods).toEqual(["postReply"]);
      expect(postedReplies(run.calls)).toEqual([{ texts: [ANSWER], block: null, excluded: [] }]);
    }),
  );

  it.effect(
    "sends the answer privately and posts only the pointer, leaving the asker out of mentions",
    () =>
      Effect.gen(function* () {
        const run = yield* carryOut({
          ending: reply(CircleAgentChoice.Reply({ message: ANSWER })),
          delivery: PRIVATE,
        });

        expect(run.exit).toEqual(
          Exit.succeed({ outcome: "answer", failureReason: Option.none(), run: Option.none() }),
        );
        expect(run.methods).toEqual(["deliverPrivately", "postReply"]);
        expect(delivered(run.calls)).toEqual([{ texts: [ANSWER], block: null }]);
        expect(privateMessages(run.calls)).toEqual([ANSWER]);
        expect(postedReplies(run.calls)).toEqual([
          { texts: [POINTER_TEXT], block: null, excluded: [MAYA.memberId] },
        ]);
        expect(JSON.stringify(run.content)).not.toContain(ANSWER);
      }),
  );

  it.effect(
    "sends a visual answer privately as agent chat components, never as circle blocks",
    () =>
      Effect.gen(function* () {
        const run = yield* carryOut({
          ending: reply(
            CircleAgentChoice.Reply({
              message: `${ANSWER}\n\n<Chart type="line" title="Rollback drills" summary="Two drills a week."><Series name="Drills"><Point label="W1" value={2} /><Point label="W2" value={3} /></Series></Chart>`,
            }),
          ),
          delivery: PRIVATE,
        });
        const [document] = Array.filterMap(run.calls, (call) =>
          call.method === "deliverPrivately" ? Option.some(call.document) : Option.none(),
        );

        expect(run.methods).toEqual(["deliverPrivately", "postReply"]);
        expect(privateMessages(run.calls)).toEqual([
          [
            ANSWER,
            "",
            '<Chart kind="line" title="Rollback drills">',
            '<Point label="W1" value={2} />',
            '<Point label="W2" value={3} />',
            "</Chart>",
          ].join("\n"),
        ]);
        expect(JSON.stringify(document)).not.toContain("integrationBlock");
        expect(JSON.stringify(run.content)).not.toContain("Rollback drills");
      }),
  );

  it.effect("keeps a private run acknowledgement's run block as a conversation chip", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(
          CircleAgentChoice.StartRun({
            acknowledgement: "Starting a run.",
            brief: "Do the work",
            agent: "reintersect",
          }),
        ),
        delivery: PRIVATE,
      });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "run", failureReason: Option.none(), run: ranOn("reintersect") }),
      );
      expect(run.methods).toEqual(["startRun", "deliverPrivately", "postReply"]);
      expect(privateMessages(run.calls)).toEqual([
        `Starting a run.\n\n<Mention type="conversation" id="${RUN_CONVERSATION_ID}" />`,
      ]);
    }),
  );

  it.effect("posts the failure reply and never the answer when private delivery fails", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(CircleAgentChoice.Reply({ message: ANSWER })),
        delivery: PRIVATE,
        failures: {
          deliverPrivately: new PrivateReplyRecipientUnavailableError({
            memberId: MAYA.memberId,
            message: "The member who asked is no longer active in this workspace.",
          }),
        },
      });

      expect(run.exit).toEqual(
        Exit.succeed({
          outcome: "failed",
          failureReason: Option.some("write_failed"),
          run: Option.none(),
        }),
      );
      expect(run.methods).toEqual(["deliverPrivately", "postReply"]);
      expect(postedReplies(run.calls)).toEqual([
        { texts: [FAILED_REPLY], block: null, excluded: [] },
      ]);
      expect(
        JSON.stringify(Array.filter(run.calls, ({ method }) => method === "postReply")),
      ).not.toContain(ANSWER);
    }),
  );

  it.effect("answers a long reply privately instead of opening a chat in the thread", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: reply(CircleAgentChoice.StartChat({ message: LONG_ANSWER, origin: "converted" })),
        delivery: PRIVATE,
      });

      expect(run.exit).toEqual(
        Exit.succeed({ outcome: "answer", failureReason: Option.none(), run: Option.none() }),
      );
      expect(run.methods).toEqual(["deliverPrivately", "postReply"]);
      expect(delivered(run.calls)).toEqual([{ texts: [LONG_ANSWER], block: null }]);
      expect(postedReplies(run.calls)).toEqual([
        { texts: [POINTER_TEXT], block: null, excluded: [MAYA.memberId] },
      ]);
    }),
  );

  it.effect("keeps a failure notice in the thread, since it carries nothing from the reads", () =>
    Effect.gen(function* () {
      const run = yield* carryOut({
        ending: CircleAgentTurnEnding.ModelFailed({ reason: "model_failed" }),
        delivery: PRIVATE,
      });

      expect(run.methods).toEqual(["postReply"]);
      expect(postedReplies(run.calls)).toEqual([
        { texts: [FAILED_REPLY], block: null, excluded: [] },
      ]);
    }),
  );
});
