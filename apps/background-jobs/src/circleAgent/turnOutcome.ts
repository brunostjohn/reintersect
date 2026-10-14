import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentReplyRoom } from "./contextTypes";
import type { CircleAgentChatOrigin } from "./outcomeTools";
import type { AgentReplyDocumentOptions } from "./replyTypes";
import type {
  CarryOutTurnOptions,
  CircleAgentRunAttempt,
  CircleAgentTurnResult,
} from "./turnOutcomeTypes";
import { documentNode, paragraphNode } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Match, Option } from "effect";
import {
  agentUnavailableReply,
  CALL_NOT_SCHEDULED_REPLY,
  CHAT_HANDOFF_LINE,
  CHAT_POINTER_LINE,
  CHAT_REQUESTED_LINE,
  FAILED_REPLY,
  noModelReply,
  staleModelReply,
} from "./copy";
import { agentReplyDocument, circleAgentReplyRoom } from "./document";
import { ReplyFooterEntry } from "./replyTypes";
import { CircleAgentWrites, ReplyLead, TurnStep } from "./turnOutcomeTypes";
import { planTurn } from "./turnPlan";
import { hasRecordedChange, loadTurnReport } from "./turnReport";

export const leadParts = (lead: ReplyLead) =>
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
  readonly room: CircleAgentReplyRoom;
}

const ledReply = ({ lead, report, block, room }: LedReplyOptions) => {
  const { markdown, footer } = leadParts(lead);

  return agentReplyDocument({ markdown, footer: [...footer, ...report], block, room });
};

const chatLine = (origin: CircleAgentChatOrigin) =>
  origin === "requested" ? CHAT_REQUESTED_LINE : CHAT_HANDOFF_LINE;

interface PostChatLineOptions {
  readonly text: string;
  readonly chatId: string;
  readonly report: ReadonlyArray<ReplyFooterEntry>;
}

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
  const room = circleAgentReplyRoom(context);
  const plan = planTurn(ending, {
    trigger: turn.trigger,
    changed: hasRecordedChange(actions),
    decisions: context.capabilities.decisions,
    request: context.source.text,
    threadRootId: turn.threadRootId,
  });
  const result: CircleAgentTurnResult = {
    outcome: plan.outcome,
    failureReason: plan.failureReason,
    run: Option.map(
      Option.liftPredicate(plan.step, TurnStep.$is("StartRun")),
      ({ agent }): CircleAgentRunAttempt => ({ agent, unavailable: Option.none() }),
    ),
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

  const postNotice = Effect.fn("circleAgent.postNotice")(function* (
    lead: ReadonlyArray<JSONContent>,
    report: boolean,
  ) {
    const footer = yield* reportFor(report);
    const reportContent = yield* Array.match(footer, {
      onEmpty: () => Effect.succeed(Array.empty<JSONContent>()),
      onNonEmpty: (entries) =>
        agentReplyDocument({
          markdown: Option.none(),
          block: Option.none(),
          footer: entries,
          room,
        }).pipe(Effect.map((document) => document.content ?? Array.empty<JSONContent>())),
    });
    const content = yield* validateTiptapDocument({
      type: "comments",
      document: documentNode([paragraphNode(lead), ...reportContent]),
    });

    yield* postContent(content);
  });

  const postNoModel = (reason: "none" | "stale", report: boolean) =>
    postNotice(
      reason === "none" ? noModelReply(replyMember) : staleModelReply(replyMember),
      report,
    );

  const postLed = (lead: ReplyLead, report: boolean) =>
    reportFor(report).pipe(
      Effect.flatMap((entries) => ledReply({ lead, report: entries, block: Option.none(), room })),
      Effect.flatMap(postContent),
    );

  const postChatLine = ({ text, chatId, report }: PostChatLineOptions) =>
    ledReply({
      lead: ReplyLead.Line({ text }),
      report,
      block: Option.some<AgentBlockAttrs>({ kind: "chat", id: chatId }),
      room,
    }).pipe(Effect.flatMap(postContent));

  const postFailedRun = (report: boolean) => {
    const explicit = turn.trigger === "explicit";
    const lead = explicit ? ReplyLead.Line({ text: FAILED_REPLY }) : ReplyLead.Empty();

    return Effect.when(postLed(lead, report), () => explicit || report).pipe(
      Effect.as<CircleAgentTurnResult>({
        ...result,
        outcome: "failed",
        failureReason: Option.some("write_failed"),
      }),
    );
  };

  const postUnscheduledCall = (report: boolean) =>
    postLed(ReplyLead.Line({ text: CALL_NOT_SCHEDULED_REPLY }), report).pipe(
      Effect.as<CircleAgentTurnResult>({
        ...result,
        outcome: "failed",
        failureReason: Option.some("write_failed"),
      }),
    );

  const performed = TurnStep.$match(plan.step, {
    PostNothing: () => Effect.succeed(result),
    PostReply: ({ lead, report }) => postLed(lead, report).pipe(Effect.as(result)),
    React: ({ key, report }) =>
      writes
        .react({ turn, member: writeMember, key })
        .pipe(
          Effect.andThen(Effect.when(postLed(ReplyLead.Empty(), true), () => report)),
          Effect.as(result),
        ),
    StartChat: ({ message, origin, threadRootId, report }) =>
      writes
        .startChat({
          turn,
          member: writeMember,
          threadRootId,
          brief: context.threadBrief,
          request: context.source.text,
          answer: message,
        })
        .pipe(
          Effect.andThen(reportFor(report)),
          Effect.flatMap((entries) =>
            postChatLine({
              text: chatLine(origin),
              chatId: turn.chatConversationId,
              report: entries,
            }),
          ),
          Effect.as(result),
          Effect.catchTag("AgentRunModelUnavailableError", () =>
            postLed(ReplyLead.Markdown({ text: message }), report).pipe(
              Effect.as<CircleAgentTurnResult>({ ...result, outcome: "answer" }),
            ),
          ),
        ),
    PostPointer: ({ chatId }) =>
      postChatLine({ text: CHAT_POINTER_LINE, chatId, report: Array.empty() }).pipe(
        Effect.as(result),
      ),
    PostNoModel: ({ reason, report }) => postNoModel(reason, report).pipe(Effect.as(result)),
    StartRun: ({ lead, brief, agent, report }) =>
      writes.startRun({ turn, member: writeMember, brief, agent }).pipe(
        Effect.andThen(reportFor(report)),
        Effect.flatMap((entries) =>
          ledReply({
            lead,
            report: entries,
            block: Option.some<AgentBlockAttrs>({ kind: "run", id: turn.runConversationId }),
            room,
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
        Effect.catchTag("AgentRunAgentUnavailableError", ({ agent: named, reason }) =>
          postNotice(
            agentUnavailableReply({ agent: named, reason, member: replyMember }),
            report,
          ).pipe(
            Effect.as<CircleAgentTurnResult>({
              outcome: "no_model",
              failureReason: Option.some("agent_unavailable"),
              run: Option.some({ agent: named, unavailable: Option.some(reason) }),
            }),
          ),
        ),
      ),
    ScheduleCall: ({ lead, call, report }) =>
      writes.scheduleCall({ turn, member: writeMember, circle: conversation.circle, call }).pipe(
        Effect.flatMap((url) =>
          reportFor(report).pipe(
            Effect.flatMap((entries) =>
              ledReply({
                lead,
                report: [...entries, ReplyFooterEntry.call({ url })],
                block: Option.none(),
                room,
              }),
            ),
          ),
        ),
        Effect.flatMap(postContent),
        Effect.as(result),
        Effect.catchTag("AgentCallNotScheduledError", () => postUnscheduledCall(report)),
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
                room,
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
        ...result,
        outcome: "failed",
        failureReason: Option.some("access_lost"),
      }),
    ),
  );
});
