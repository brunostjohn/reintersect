import type { CircleAgentOutcome } from "@reintersect/database/generatedClient";
import type { CircleAgentTurnFailureReason } from "@reintersect/effect/services";
import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { AgentReplyDocumentOptions } from "./replyTypes";
import type {
  CarryOutTurnOptions,
  CircleAgentTurnResult,
  TurnFacts,
  TurnPlan,
} from "./turnOutcomeTypes";
import { documentNode, paragraphNode } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Match, Option, String } from "effect";
import {
  FAILED_REPLY,
  HANDOFF_ACKNOWLEDGEMENT,
  noModelReply,
  OUT_OF_TIME_LINE,
  PAUSED_REPLY,
  RUN_ACKNOWLEDGEMENT_FALLBACK,
  staleModelReply,
} from "./copy";
import { agentReplyDocument } from "./document";
import { CircleAgentChoice } from "./outcomeTools";
import { ReplyFooterEntry } from "./replyTypes";
import { CircleAgentTurnEnding, CircleAgentWrites, ReplyLead, TurnStep } from "./turnOutcomeTypes";
import { hasRecordedChange, loadTurnReport } from "./turnReport";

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

const unfinishedPlan = (facts: TurnFacts) =>
  Match.value(facts).pipe(
    Match.when({ changed: true }, outOfTimeReport),
    Match.when({ trigger: "explicit" }, ({ request }) =>
      planned(
        "handoff",
        TurnStep.StartRun({
          lead: ReplyLead.Line({ text: HANDOFF_ACKNOWLEDGEMENT }),
          brief: request,
          report: false,
        }),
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

const chosenPlan = (choice: CircleAgentChoice, facts: TurnFacts) =>
  CircleAgentChoice.$match(choice, {
    Reply: ({ message }) =>
      planned(
        "answer",
        TurnStep.PostReply({ lead: ReplyLead.Markdown({ text: message }), report: facts.changed }),
      ),
    StartRun: ({ acknowledgement, brief }) =>
      planned(
        "run",
        TurnStep.StartRun({
          lead: acknowledgementLead(acknowledgement),
          brief,
          report: facts.changed,
        }),
      ),
    StartDecision: () =>
      facts.decisions
        ? planned("decision", TurnStep.StartDecision({ report: facts.changed }))
        : invalidChoicePlan(facts),
    StayQuiet: () =>
      Match.value(facts).pipe(
        Match.when({ trigger: "explicit" }, invalidChoicePlan),
        Match.when({ changed: true }, reportOnly),
        Match.orElse(() => planned("quiet", TurnStep.PostNothing())),
      ),
  });

const failedPlan = (facts: TurnFacts) =>
  Match.value(facts).pipe(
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

const noModelPlan = (facts: TurnFacts, reason: "none" | "stale") =>
  Match.value(facts).pipe(
    Match.when({ trigger: "explicit" }, () =>
      planned("no_model", TurnStep.PostNoModel({ reason, report: false })),
    ),
    Match.orElse(() => planned("no_model", TurnStep.PostNothing())),
  );

const recoveredPlan = (facts: TurnFacts) =>
  Match.value(facts).pipe(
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
    Recovered: () => recoveredPlan(facts),
  });

const leadParts = (lead: ReplyLead) =>
  ReplyLead.$match(lead, {
    Markdown: ({ text }) => ({
      markdown: Option.some(text),
      footer: Array.empty<ReplyFooterEntry>(),
    }),
    Line: ({ text }) => ({
      markdown: Option.none<string>(),
      footer: [ReplyFooterEntry.line({ text })],
    }),
    Empty: () => ({ markdown: Option.none<string>(), footer: Array.empty<ReplyFooterEntry>() }),
  });

interface LedReplyOptions {
  readonly lead: ReplyLead;
  readonly report: ReadonlyArray<ReplyFooterEntry>;
  readonly block: AgentReplyDocumentOptions["block"];
}

const ledReply = ({ lead, report, block }: LedReplyOptions) => {
  const { markdown, footer } = leadParts(lead);

  return agentReplyDocument({ markdown, footer: [...footer, ...report], block });
};

export const carryOutTurn = Effect.fn("circleAgent.carryOutTurn")(function* ({
  turn,
  context,
  ending,
  actions,
}: CarryOutTurnOptions) {
  const writes = yield* CircleAgentWrites;

  const { member, conversation } = context;
  const writeMember = { memberId: member.memberId, userId: member.userId, orgId: member.orgId };
  const replyMember = { id: member.memberId, name: member.name };
  const plan = planTurn(ending, {
    trigger: turn.trigger,
    changed: hasRecordedChange(actions),
    decisions: context.capabilities.decisions,
    request: context.source.text,
  });
  const result: CircleAgentTurnResult = {
    outcome: plan.outcome,
    failureReason: plan.failureReason,
  };

  yield* Effect.annotateCurrentSpan({
    "circle_agent.ending": ending._tag,
    "circle_agent.step": plan.step._tag,
    "circle_agent.outcome": plan.outcome,
  });

  const reportFor = (included: boolean) =>
    Effect.if(included, {
      onTrue: () =>
        loadTurnReport({
          actions,
          member,
          circle: conversation.circle,
          organizationId: member.orgId,
        }),
      onFalse: () => Effect.succeed(Array.empty<ReplyFooterEntry>()),
    });

  const postContent = (content: JSONContent) =>
    writes.postReply({ turn, member: writeMember, content });

  const postNoModel = Effect.fn("circleAgent.postNoModel")(function* (
    reason: "none" | "stale",
    report: boolean,
  ) {
    const footer = yield* reportFor(report);
    const reportContent = yield* Array.match(footer, {
      onEmpty: () => Effect.succeed(Array.empty<JSONContent>()),
      onNonEmpty: (entries) =>
        agentReplyDocument({ markdown: Option.none(), block: Option.none(), footer: entries }).pipe(
          Effect.map((document) => document.content ?? Array.empty<JSONContent>()),
        ),
    });
    const lead = reason === "none" ? noModelReply(replyMember) : staleModelReply(replyMember);
    const content = yield* validateTiptapDocument({
      type: "comments",
      document: documentNode([paragraphNode(lead), ...reportContent]),
    });

    yield* postContent(content);
  });

  const postFailedRun = (report: boolean) => {
    const explicit = turn.trigger === "explicit";
    const lead = explicit ? ReplyLead.Line({ text: FAILED_REPLY }) : ReplyLead.Empty();

    return Effect.when(
      reportFor(report).pipe(
        Effect.flatMap((entries) => ledReply({ lead, report: entries, block: Option.none() })),
        Effect.flatMap(postContent),
      ),
      () => explicit || report,
    ).pipe(
      Effect.as<CircleAgentTurnResult>({
        outcome: "failed",
        failureReason: Option.some("write_failed"),
      }),
    );
  };

  const performed = TurnStep.$match(plan.step, {
    PostNothing: () => Effect.succeed(result),
    PostReply: ({ lead, report }) =>
      reportFor(report).pipe(
        Effect.flatMap((entries) => ledReply({ lead, report: entries, block: Option.none() })),
        Effect.flatMap(postContent),
        Effect.as(result),
      ),
    PostNoModel: ({ reason, report }) => postNoModel(reason, report).pipe(Effect.as(result)),
    StartRun: ({ lead, brief, report }) =>
      writes.startRun({ turn, member: writeMember, brief }).pipe(
        Effect.andThen(reportFor(report)),
        Effect.flatMap((entries) =>
          ledReply({
            lead,
            report: entries,
            block: Option.some<AgentBlockAttrs>({ kind: "run", id: turn.runConversationId }),
          }),
        ),
        Effect.flatMap(postContent),
        Effect.as(result),
        Effect.catchTag("AgentRunModelUnavailableError", (error) =>
          Match.value(error.reason).pipe(
            Match.whenOr("no_model", "credentials_missing", () =>
              postNoModel("none", report).pipe(
                Effect.as<CircleAgentTurnResult>({ ...result, outcome: "no_model" }),
              ),
            ),
            Match.orElse(() => postFailedRun(report)),
          ),
        ),
      ),
    StartDecision: ({ report }) =>
      writes.startDecision({ turn, member: writeMember }).pipe(
        Effect.flatMap((decisionRunId) =>
          reportFor(report).pipe(
            Effect.flatMap((entries) =>
              agentReplyDocument({
                markdown: Option.none(),
                footer: entries,
                block: Option.some<AgentBlockAttrs>({ kind: "decision", id: decisionRunId }),
              }),
            ),
          ),
        ),
        Effect.flatMap(postContent),
        Effect.as(result),
      ),
  });

  return yield* performed.pipe(
    Effect.catchTag("AgentWriteAccessLostError", () =>
      Effect.succeed<CircleAgentTurnResult>({
        outcome: "failed",
        failureReason: Option.some("access_lost"),
      }),
    ),
  );
});
