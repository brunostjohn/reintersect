import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import type { CircleAgentReplyRoom } from "./contextTypes";
import type { CircleAgentModelUnavailableReason } from "./loopTypes";
import type { CircleAgentChatOrigin } from "./outcomeTools";
import type { AgentReplyDocumentOptions } from "./replyTypes";
import type {
  CarryOutTurnOptions,
  CircleAgentRunAttempt,
  CircleAgentTurnResult,
} from "./turnOutcomeTypes";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Array, type Data, Effect, Match, Option } from "effect";
import { ReplyDelivery } from "#circleAgent/dmReach/index";
import { runAttentionFooter } from "#circleAgent/runReport/footer";
import { postAnswer } from "./answerDelivery";
import {
  agentUnavailableReply,
  CALL_NOT_SCHEDULED_REPLY,
  CHAT_HANDOFF_LINE,
  CHAT_POINTER_LINE,
  CHAT_REQUESTED_LINE,
  FAILED_REPLY,
  noModelReply,
  POOL_UNAVAILABLE_REPLY,
  runReportFallbackLine,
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

type LedPostOptions = Omit<LedReplyOptions, "room">;

const chatLine = (origin: CircleAgentChatOrigin) =>
  origin === "requested" ? CHAT_REQUESTED_LINE : CHAT_HANDOFF_LINE;

type StartChatStep = Data.TaggedEnum.Value<TurnStep, "StartChat">;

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
  memberSubscription,
}: CarryOutTurnOptions) {
  const writes = yield* CircleAgentWrites;

  const { member, conversation } = context;
  const writeMember = { memberId: member.memberId, userId: member.userId, orgId: member.orgId };
  const replyMember = { id: member.memberId, name: member.name };
  const replyRoom = circleAgentReplyRoom(context);
  const room = Option.isSome(context.run) ? { ...replyRoom, roster: [] } : replyRoom;
  const plan = planTurn(ending, {
    trigger: turn.trigger,
    memberSubscription,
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

  const attention = runAttentionFooter(context.run);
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
    }).pipe(Effect.map((entries) => [...entries, ...attention]));

  const delivery = yield* Effect.cached(
    writes.replyDelivery({
      turnId: turn.id,
      circleId: conversation.circle.id,
      askerMemberId: member.memberId,
    }),
  );

  const postContent = (content: JSONContent) =>
    writes.postReply({ turn, member: writeMember, content });

  const postLedReply = ({ lead, report, block }: LedPostOptions) => {
    const postCompiled = () =>
      ledReply({ lead, report, block, room }).pipe(Effect.flatMap(postContent));

    return ReplyLead.$match(lead, {
      Markdown: ({ text }) =>
        postAnswer({
          turn,
          member: writeMember,
          circleId: conversation.circle.id,
          delivery,
          answer: text,
          footer: report,
          block,
          room,
          timeZone: member.timeZone,
        }),
      Line: postCompiled,
      Empty: postCompiled,
    });
  };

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

  const postNoModel = (reason: CircleAgentModelUnavailableReason, report: boolean) =>
    postNotice(
      Match.value(reason).pipe(
        Match.when("none", () => noModelReply(replyMember)),
        Match.when("stale", () => staleModelReply(replyMember)),
        Match.when("pool_unavailable", () => [textNode(POOL_UNAVAILABLE_REPLY)]),
        Match.exhaustive,
      ),
      report,
    );

  const postLed = (lead: ReplyLead, report: boolean) =>
    reportFor(report).pipe(
      Effect.flatMap((entries) => postLedReply({ lead, report: entries, block: Option.none() })),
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

  const answerInThread = ({ message, report }: StartChatStep) =>
    postLed(ReplyLead.Markdown({ text: message }), report).pipe(
      Effect.as<CircleAgentTurnResult>({ ...result, outcome: "answer" }),
    );

  const startChat = (step: StartChatStep) =>
    writes
      .startChat({
        turn,
        member: writeMember,
        threadRootId: step.threadRootId,
        brief: context.threadBrief,
        request: context.source.text,
        answer: step.message,
      })
      .pipe(
        Effect.andThen(reportFor(step.report)),
        Effect.flatMap((entries) =>
          postChatLine({
            text: chatLine(step.origin),
            chatId: turn.chatConversationId,
            report: entries,
          }),
        ),
        Effect.as(result),
        Effect.catchTag("AgentRunModelUnavailableError", () => answerInThread(step)),
      );

  const postUndelivered = postLed(ReplyLead.Line({ text: FAILED_REPLY }), false).pipe(
    Effect.as<CircleAgentTurnResult>({
      ...result,
      outcome: "failed",
      failureReason: Option.some("write_failed"),
    }),
  );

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
    StartChat: (step) =>
      delivery.pipe(
        Effect.flatMap((resolved) =>
          Effect.if(ReplyDelivery.$is("Private")(resolved), {
            onTrue: () => answerInThread(step),
            onFalse: () => startChat(step),
          }),
        ),
      ),
    PostPointer: ({ chatId }) =>
      postChatLine({ text: CHAT_POINTER_LINE, chatId, report: Array.empty() }).pipe(
        Effect.as(result),
      ),
    PostNoModel: ({ reason, report }) => postNoModel(reason, report).pipe(Effect.as(result)),
    PostRunReport: () =>
      Option.match(context.run, {
        onNone: () => Effect.succeed<CircleAgentTurnResult>({ ...result, outcome: "failed" }),
        onSome: (run) => postNotice(runReportFallbackLine(run), false).pipe(Effect.as(result)),
      }),
    StartRun: ({ lead, brief, agent, report }) =>
      writes.startRun({ turn, member: writeMember, brief, agent }).pipe(
        Effect.andThen(reportFor(report)),
        Effect.flatMap((entries) =>
          postLedReply({
            lead,
            report: entries,
            block: Option.some<AgentBlockAttrs>({ kind: "run", id: turn.runConversationId }),
          }),
        ),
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
              postLedReply({
                lead,
                report: [...entries, ReplyFooterEntry.call({ url })],
                block: Option.none(),
              }),
            ),
          ),
        ),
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
    Effect.catchTag("PrivateReplyUndeliveredError", () => postUndelivered),
    Effect.catchTag("AgentWriteAccessLostError", () =>
      Effect.succeed<CircleAgentTurnResult>({
        ...result,
        outcome: "failed",
        failureReason: Option.some("access_lost"),
      }),
    ),
  );
});
