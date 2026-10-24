import type { CircleAgentOutcome } from "@reintersect/database/generatedClient";
import type { CircleAgentTurnFailureReason } from "@reintersect/effect/services";
import type { CircleAgentModelUnavailableReason } from "./loopTypes";
import type { TurnFacts, TurnPlan } from "./turnOutcomeTypes";
import { ConversationType } from "@reintersect/database";
import { Array, Match, Option, pipe, String } from "effect";
import {
  FAILED_REPLY,
  HANDOFF_ACKNOWLEDGEMENT,
  OUT_OF_TIME_LINE,
  PAUSED_REPLY,
  RUN_ACKNOWLEDGEMENT_FALLBACK,
} from "./copy";
import { CircleAgentChoice } from "./outcomeTools";
import { CircleAgentTurnEnding, ReplyLead, TurnStep } from "./turnOutcomeTypes";

const planned = (outcome: CircleAgentOutcome, step: TurnStep): TurnPlan => ({
  outcome,
  step,
  failureReason: Option.none(),
});

const withReason = (plan: TurnPlan, reason: CircleAgentTurnFailureReason): TurnPlan => ({
  ...plan,
  failureReason: Option.some(reason),
});

const outOfTimeReport = () =>
  planned(
    "report",
    TurnStep.PostReply({ lead: ReplyLead.Line({ text: OUT_OF_TIME_LINE }), report: true }),
  );

const reportOnly = () =>
  planned("report", TurnStep.PostReply({ lead: ReplyLead.Empty(), report: true }));

const runReportFallback = () => planned("report", TurnStep.PostRunReport());

const RUN_AGENT_MENTIONS = [
  [ConversationType.claudeCode, /\bclaude(?:\s+|-)code\b/i],
  [ConversationType.codex, /\bcodex\b/i],
] as const;

const namedRunAgent = (request: string) => {
  const named = Array.filterMap(RUN_AGENT_MENTIONS, ([agent, pattern]) =>
    Option.liftPredicate(agent, () => pattern.test(request)),
  );

  return pipe(
    Array.head(named),
    Option.filter(() => named.length === 1),
    Option.getOrElse((): ConversationType => ConversationType.reintersect),
  );
};

const unfinishedPlan = (facts: TurnFacts) =>
  Match.value(facts).pipe(
    Match.when({ trigger: "runReport" }, runReportFallback),
    Match.when({ changed: true }, outOfTimeReport),
    Match.when({ trigger: "explicit", memberSubscription: true }, ({ request }) =>
      planned(
        "handoff",
        TurnStep.StartRun({
          lead: ReplyLead.Line({ text: HANDOFF_ACKNOWLEDGEMENT }),
          brief: request,
          agent: namedRunAgent(request),
          report: false,
        }),
      ),
    ),
    Match.when({ trigger: "explicit" }, () =>
      planned(
        "failed",
        TurnStep.PostReply({ lead: ReplyLead.Line({ text: FAILED_REPLY }), report: false }),
      ),
    ),
    Match.orElse(() => planned("quiet", TurnStep.PostNothing())),
  );

const invalidChoicePlan = (facts: TurnFacts) =>
  withReason(unfinishedPlan(facts), "invalid_outcome");

const acknowledgementLead = (acknowledgement: string) =>
  String.isNonEmpty(String.trim(acknowledgement))
    ? ReplyLead.Markdown({ text: acknowledgement })
    : ReplyLead.Line({ text: RUN_ACKNOWLEDGEMENT_FALLBACK });

const answerPlan = (message: string, facts: TurnFacts) =>
  planned(
    "answer",
    TurnStep.PostReply({ lead: ReplyLead.Markdown({ text: message }), report: facts.changed }),
  );

const chosenPlan = (choice: CircleAgentChoice, facts: TurnFacts) =>
  CircleAgentChoice.$match(choice, {
    Reply: ({ message }) => answerPlan(message, facts),
    React: ({ key }) => planned("reaction", TurnStep.React({ key, report: facts.changed })),
    StartChat: ({ message, origin }) =>
      Option.match(
        Option.filter(Option.fromNullable(facts.threadRootId), () => facts.trigger !== "checkBack"),
        {
          onNone: () => answerPlan(message, facts),
          onSome: (threadRootId) =>
            planned(
              "chat",
              TurnStep.StartChat({ message, origin, threadRootId, report: facts.changed }),
            ),
        },
      ),
    ScheduleCall: ({ message, call }) =>
      planned(
        "call",
        TurnStep.ScheduleCall({
          lead: ReplyLead.Markdown({ text: message }),
          call,
          report: facts.changed,
        }),
      ),
    StartRun: ({ acknowledgement, brief, agent }) =>
      planned(
        "run",
        TurnStep.StartRun({
          lead: acknowledgementLead(acknowledgement),
          brief,
          agent,
          report: facts.changed,
        }),
      ),
    StartDecision: () =>
      facts.decisions
        ? planned("decision", TurnStep.StartDecision({ report: facts.changed }))
        : invalidChoicePlan(facts),
    OpenSharedConversation: () => invalidChoicePlan(facts),
    StayQuiet: () =>
      Match.value(facts).pipe(
        Match.when({ trigger: "explicit" }, invalidChoicePlan),
        Match.when({ changed: true }, reportOnly),
        Match.orElse(() => planned("quiet", TurnStep.PostNothing())),
      ),
  });

const failedPlan = (facts: TurnFacts) =>
  Match.value(facts).pipe(
    Match.when({ trigger: "runReport" }, runReportFallback),
    Match.when({ changed: true }, reportOnly),
    Match.when({ trigger: "explicit" }, () =>
      planned(
        "failed",
        TurnStep.PostReply({ lead: ReplyLead.Line({ text: FAILED_REPLY }), report: false }),
      ),
    ),
    Match.orElse(() => planned("failed", TurnStep.PostNothing())),
  );

const pausedPlan = (facts: TurnFacts) =>
  Match.value(facts).pipe(
    Match.when({ trigger: "explicit" }, () =>
      planned(
        "failed",
        TurnStep.PostReply({ lead: ReplyLead.Line({ text: PAUSED_REPLY }), report: false }),
      ),
    ),
    Match.orElse(() => planned("failed", TurnStep.PostNothing())),
  );

const noModelPlan = (facts: TurnFacts, reason: CircleAgentModelUnavailableReason) =>
  Match.value(facts).pipe(
    Match.when({ trigger: "runReport" }, runReportFallback),
    Match.when({ trigger: "explicit" }, () =>
      planned("no_model", TurnStep.PostNoModel({ reason, report: false })),
    ),
    Match.orElse(() => planned("no_model", TurnStep.PostNothing())),
  );

const movedPlan = (facts: TurnFacts, chatId: string) =>
  Match.value(facts).pipe(
    Match.when({ trigger: "runReport" }, runReportFallback),
    Match.when({ trigger: "explicit" }, () => planned("pointer", TurnStep.PostPointer({ chatId }))),
    Match.orElse(() => planned("quiet", TurnStep.PostNothing())),
  );

const recoveredPlan = (facts: TurnFacts) =>
  Match.value(facts).pipe(
    Match.when({ trigger: "runReport" }, runReportFallback),
    Match.when({ changed: true }, outOfTimeReport),
    Match.orElse(() => withReason(planned("failed", TurnStep.PostNothing()), "invalid_outcome")),
  );

export const planTurn = (ending: CircleAgentTurnEnding, facts: TurnFacts) =>
  CircleAgentTurnEnding.$match(ending, {
    Chose: ({ choice }) => chosenPlan(choice, facts),
    Exhausted: () => unfinishedPlan(facts),
    Silent: () => unfinishedPlan(facts),
    ModelFailed: ({ reason }) => withReason(failedPlan(facts), reason),
    ModelUnavailable: ({ reason }) => noModelPlan(facts, reason),
    Paused: () => withReason(pausedPlan(facts), "agents_paused"),
    ThreadBusy: () => withReason(failedPlan(facts), "thread_busy"),
    Recovered: () => recoveredPlan(facts),
    Moved: ({ chatId }) => movedPlan(facts, chatId),
  });
