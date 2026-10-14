import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentActionRecord } from "#circleAgent/turnTypes";
import type { DmAgentContext } from "./context.ts";
import type { DmAgentPlan } from "./plan.ts";
import { documentNode, paragraphNode } from "@reintersect/tiptap/isomorphic";
import { Cause, Data, Effect, Match, Option, String } from "effect";
import {
  agentUnavailableReply,
  CALL_NOT_SCHEDULED_REPLY,
  FAILED_REPLY,
  HANDOFF_ACKNOWLEDGEMENT,
  noModelReply,
  OUT_OF_TIME_LINE,
  RUN_ACKNOWLEDGEMENT_FALLBACK,
} from "#circleAgent/copy";
import { ReplyLead } from "#circleAgent/turnOutcomeTypes";
import { hasRecordedChange } from "#circleAgent/turnReport";
import { planDmCall } from "./call.ts";
import { reactInDm } from "./reaction.ts";
import { composeDmReply, type DmAgentOutcome, dmAgentAnswer, textReply } from "./reply.ts";
import { startDmRun } from "./run.ts";

export interface DmPlanTurn {
  readonly id: string;
  readonly agentMessageId: string;
  readonly runConversationId: string;
  readonly sourceMessageId: string;
}

export interface CarryOutDmPlanOptions {
  readonly plan: DmAgentPlan;
  readonly turn: DmPlanTurn;
  readonly context: DmAgentContext;
  readonly actions: ReadonlyArray<CircleAgentActionRecord>;
}

type RunStart = Data.TaggedEnum<{
  Started: Record<never, never>;
  Unavailable: { readonly notice: ReadonlyArray<JSONContent> };
  Failed: Record<never, never>;
}>;

const RunStart = Data.taggedEnum<RunStart>();

type RunPlan = Extract<DmAgentPlan, { readonly kind: "run" }>;

interface StartPlannedRunOptions {
  readonly run: RunPlan;
  readonly turn: DmPlanTurn;
  readonly context: DmAgentContext;
}

const startPlannedRun = ({ run, turn, context }: StartPlannedRunOptions) => {
  const member = { id: context.mentioner.memberId, name: context.mentioner.name };

  return startDmRun({
    turn,
    member: context.subject,
    partnerMemberId: context.partner.memberId,
    brief: run.brief,
    agent: run.agent,
  }).pipe(
    Effect.as<RunStart>(RunStart.Started()),
    Effect.catchTags({
      AgentRunModelUnavailableError: ({ reason }) =>
        Effect.succeed<RunStart>(
          reason === "no_model" || reason === "credentials_missing"
            ? RunStart.Unavailable({ notice: noModelReply(member) })
            : RunStart.Failed(),
        ),
      AgentRunAgentUnavailableError: ({ agent, reason }) =>
        Effect.succeed<RunStart>(
          RunStart.Unavailable({ notice: agentUnavailableReply({ agent, reason, member }) }),
        ),
    }),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("A run could not start from a direct message", {
        cause: Cause.pretty(cause),
        turnId: turn.id,
      }).pipe(Effect.as<RunStart>(RunStart.Failed())),
    ),
  );
};

type CallPlan = Extract<DmAgentPlan, { readonly kind: "call" }>;

interface SchedulePlannedCallOptions {
  readonly plan: CallPlan;
  readonly turn: DmPlanTurn;
  readonly context: DmAgentContext;
}

const schedulePlannedCall = ({ plan, turn, context }: SchedulePlannedCallOptions) =>
  planDmCall({
    member: context.subject,
    partnerMemberId: context.partner.memberId,
    call: plan.call,
  }).pipe(
    Effect.as(true),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("A call could not be scheduled from a direct message", {
        cause: Cause.pretty(cause),
        turnId: turn.id,
      }).pipe(Effect.as(false)),
    ),
  );

interface ReactAsPlannedOptions {
  readonly key: string;
  readonly turn: DmPlanTurn;
  readonly context: DmAgentContext;
}

const reactAsPlanned = ({ key, turn, context }: ReactAsPlannedOptions) =>
  reactInDm({
    turn,
    member: context.subject,
    partnerMemberId: context.partner.memberId,
    key,
  }).pipe(
    Effect.as(true),
    Effect.catchAllCause((cause) =>
      Effect.logWarning("A reaction could not be added in a direct message", {
        cause: Cause.pretty(cause),
        turnId: turn.id,
      }).pipe(Effect.as(false)),
    ),
  );

const runLead = ({ acknowledgement, handoff }: RunPlan) => {
  if (String.isNonEmpty(String.trim(acknowledgement))) {
    return ReplyLead.Markdown({ text: acknowledgement });
  }

  return ReplyLead.Line({ text: handoff ? HANDOFF_ACKNOWLEDGEMENT : RUN_ACKNOWLEDGEMENT_FALLBACK });
};

export const carryOutDmPlan = Effect.fn("dmExtras.agent.carryOut")(function* ({
  plan,
  turn,
  context,
  actions,
}: CarryOutDmPlanOptions) {
  const reply = (lead: ReplyLead, block: Option.Option<AgentBlockAttrs> = Option.none()) =>
    composeDmReply({
      lead,
      block,
      actions,
      pair: context.pair,
      asker: context.mentioner,
      room: context.room,
    });
  const posted = (outcome: DmAgentOutcome) => (content: JSONContent) =>
    dmAgentAnswer(outcome, Option.some(content));

  yield* Effect.annotateCurrentSpan({ "dm_agent.turn_id": turn.id, "dm_agent.plan": plan.kind });

  return yield* Match.value(plan).pipe(
    Match.discriminatorsExhaustive("kind")({
      answer: ({ message }) =>
        Effect.map(reply(ReplyLead.Markdown({ text: message })), posted("answer")),
      notice: ({ text }) => Effect.map(reply(ReplyLead.Line({ text })), posted("answer")),
      react: ({ key }) =>
        Effect.flatMap(reactAsPlanned({ key, turn, context }), (reacted) => {
          if (!reacted) {
            return Effect.map(reply(ReplyLead.Line({ text: FAILED_REPLY })), posted("failed"));
          }

          return hasRecordedChange(actions)
            ? Effect.map(reply(ReplyLead.Empty()), posted("reaction"))
            : Effect.succeed(dmAgentAnswer("reaction", Option.none()));
        }),
      call: (call) =>
        Effect.flatMap(schedulePlannedCall({ plan: call, turn, context }), (scheduled) =>
          scheduled
            ? Effect.map(reply(ReplyLead.Markdown({ text: call.message })), posted("call"))
            : Effect.map(
                reply(ReplyLead.Line({ text: CALL_NOT_SCHEDULED_REPLY })),
                posted("failed"),
              ),
        ),
      run: (run) =>
        Effect.flatMap(
          startPlannedRun({ run, turn, context }),
          RunStart.$match({
            Started: () =>
              Effect.map(
                reply(
                  runLead(run),
                  Option.some<AgentBlockAttrs>({ kind: "run", id: turn.runConversationId }),
                ),
                posted(run.handoff ? "handoff" : "run"),
              ),
            Unavailable: ({ notice }) =>
              Effect.succeed(
                dmAgentAnswer("no_model", Option.some(documentNode([paragraphNode(notice)]))),
              ),
            Failed: () =>
              Effect.map(reply(ReplyLead.Line({ text: FAILED_REPLY })), posted("failed")),
          }),
        ),
    }),
  );
});

export type UnplannedDmReplyOptions = Pick<CarryOutDmPlanOptions, "context" | "actions">;

export const unplannedDmReply = ({ context, actions }: UnplannedDmReplyOptions) =>
  hasRecordedChange(actions)
    ? composeDmReply({
        lead: ReplyLead.Line({ text: OUT_OF_TIME_LINE }),
        block: Option.none(),
        actions,
        pair: context.pair,
        asker: context.mentioner,
        room: context.room,
      }).pipe(Effect.map((content) => dmAgentAnswer("report", Option.some(content))))
    : Effect.succeed(dmAgentAnswer("failed", Option.some(textReply(FAILED_REPLY))));
