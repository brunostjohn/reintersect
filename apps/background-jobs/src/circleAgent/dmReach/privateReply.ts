import type { TranscriptRowsOptions } from "@reintersect/database/agentTranscript";
import type { DeliverPrivatelyOptions } from "./types.ts";
import { createId } from "@paralleldrive/cuid2";
import { AGENT_INITIATION_SYSTEM_EVENT_KIND, PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import { transcriptMessageData } from "@reintersect/database/agentTranscript/prisma";
import { createUlid } from "@reintersect/database/ulid";
import { AnalyticsService } from "@reintersect/effect/services";
import { userDisplayName } from "@reintersect/effect/utils";
import { documentNode, paragraphNode, serializeAgentMention } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Clock, Effect, Option } from "effect";
import { createTranscriptRows } from "#ai/transcript/index";
import { privateReplyPointerLine } from "#circleAgent/copy";
import { Notifications } from "#exports/services/notifications";
import { INITIATION_TITLES } from "#memory/initiations/copy";
import { initiationModel } from "#memory/initiations/model";
import { PrivateReplyRecipientUnavailableError } from "./types.ts";

const PRIVATE_REPLY_TRIGGER = "circle_private_reply";

export const privateReplySubjectKey = (turnId: string) => `${PRIVATE_REPLY_TRIGGER}:${turnId}`;

interface PrivateReplyBriefOptions {
  readonly askerName: string;
  readonly circleId: string;
  readonly postId: string;
}

const privateReplyBrief = ({ askerName, circleId, postId }: PrivateReplyBriefOptions) =>
  [
    `Your agent opened this conversation to answer what ${askerName} asked in ${serializeAgentMention({ itemType: "post", id: postId }) ?? "a conversation"} in ${serializeAgentMention({ itemType: "circle", id: circleId }) ?? "a circle"}.`,
    "The answer drew on direct messages with someone who hasn't joined that circle, so it came here privately instead of being posted there.",
    "Keep what came from those direct messages in this conversation unless they ask you to share it.",
  ].join(" ");

interface PrivateReplyRecipientOptions extends DeliverPrivatelyOptions {
  readonly askerName: string;
  readonly askerUserId: string;
}

const openPrivateReply = Effect.fn("circleAgent.dmReach.openPrivateReply")(function* ({
  turnId,
  organizationId,
  askerMemberId,
  circleId,
  postId,
  message: text,
  askerName,
  askerUserId,
}: PrivateReplyRecipientOptions) {
  const db = yield* PrismaService;

  const model = yield* initiationModel({
    memberId: askerMemberId,
    organizationId,
    userId: askerUserId,
  });
  const now = new Date(yield* Clock.currentTimeMillis);
  const conversationId = createId();
  const systemEventId = createId();
  const assistantMessageId = createId();
  const briefEventId = createUlid(now.getTime());
  const replyEventId = createUlid(now.getTime() + 1);
  const message = {
    id: assistantMessageId,
    parts: [{ type: "text", text, state: "done" }],
    metadata: { timing: { startedAt: now.getTime(), finishedAt: now.getTime(), steps: [] } },
  } satisfies TranscriptRowsOptions["message"];
  const rows = transcriptRows({
    conversationId,
    parentEvent: { id: replyEventId, sortPath: replyEventId },
    message,
    settled: true,
  });
  const modelColumns = {
    modelProvider: Option.getOrNull(Option.map(model, ({ modelProvider }) => modelProvider)),
    modelId: Option.getOrNull(Option.map(model, ({ modelId }) => modelId)),
    reasoningEffort: Option.getOrNull(
      Option.flatMapNullable(model, ({ reasoningEffort }) => reasoningEffort),
    ),
  };

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* db.memberAgentConversation.create({
        data: {
          id: conversationId,
          memberId: askerMemberId,
          organizationId,
          purpose: "chat",
          title: INITIATION_TITLES[PRIVATE_REPLY_TRIGGER],
          initiatedFromPostId: postId,
          ...modelColumns,
          state: { create: { eventCount: 2, messageCount: 1 } },
          lastMessageAt: now,
          lastRespondedAt: now,
          lastRespondedById: askerMemberId,
          participants: { create: { memberId: askerMemberId, lastParticipatedAt: now } },
          systemEvents: {
            create: {
              id: systemEventId,
              kind: AGENT_INITIATION_SYSTEM_EVENT_KIND,
              data: { summary: privateReplyBrief({ askerName, circleId, postId }) },
            },
          },
          assistantMessages: {
            create: {
              id: assistantMessageId,
              ...transcriptMessageData({ message, rows, seededAt: now }),
              ...modelColumns,
            },
          },
        },
      });
      yield* db.memberAgentConversationEvent.createMany({
        data: [
          { id: briefEventId, conversationId, sortPath: briefEventId, systemEventId },
          { id: replyEventId, conversationId, sortPath: replyEventId, assistantMessageId },
        ],
      });
      yield* createTranscriptRows(rows);
      yield* db.memberAgentInitiation.create({
        data: {
          organizationId,
          memberId: askerMemberId,
          dayLocal: null,
          subjectKey: privateReplySubjectKey(turnId),
          trigger: PRIVATE_REPLY_TRIGGER,
          status: "opened",
          memoryIds: [],
          conversationId,
        },
      });
    }),
  );

  return conversationId;
});

interface AnnouncePrivateReplyOptions extends PrivateReplyRecipientOptions {
  readonly conversationId: string;
}

const announcePrivateReply = Effect.fn("circleAgent.dmReach.announcePrivateReply")(function* ({
  turnId,
  organizationId,
  askerMemberId,
  askerUserId,
  circleId,
  document,
  conversationId,
}: AnnouncePrivateReplyOptions) {
  const analytics = yield* AnalyticsService;
  const notify = yield* Notifications;

  const body = yield* convertToPlainText("comments", document).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.succeed("")),
  );

  yield* notify("agent-conversation-initiated", {
    payload: { conversationId, body, reason: "privateReply" },
    idempotencyKey: conversationId,
  }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Failed to queue the private reply notification", {
        cause,
        conversationId,
      }),
    ),
  );
  yield* analytics
    .forSubject({ circleId, memberId: askerMemberId, orgId: organizationId, userId: askerUserId })
    .capture("circle_agent_reply_delivered_privately", {
      reason: "dm_participants",
      $insert_id: `circle-agent-private-reply-${turnId}`,
    });
});

export const deliverPrivately = Effect.fn("circleAgent.dmReach.deliverPrivately")(function* (
  options: DeliverPrivatelyOptions,
) {
  const db = yield* PrismaService;

  const { turnId, organizationId, askerMemberId } = options;
  const asker = yield* db.member
    .findFirst({
      where: { id: askerMemberId, organizationId, deactivated: false },
      select: { userId: true, user: { select: { firstName: true, lastName: true, name: true } } },
    })
    .pipe(
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(
          new PrivateReplyRecipientUnavailableError({
            memberId: askerMemberId,
            message: "The member who asked is no longer active in this workspace.",
          }),
        ),
      ),
    );
  const recipient = {
    ...options,
    askerName: userDisplayName(asker.user),
    askerUserId: asker.userId,
  };
  const delivered = yield* db.memberAgentInitiation
    .findUnique({
      where: {
        memberId_subjectKey: {
          memberId: askerMemberId,
          subjectKey: privateReplySubjectKey(turnId),
        },
      },
      select: { conversationId: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  yield* Effect.annotateCurrentSpan({
    "circle_agent.turn_id": turnId,
    "circle_agent.private_reply_retried": Option.isSome(delivered),
  });

  const conversationId = yield* Option.match(delivered, {
    onNone: () => Effect.map(openPrivateReply(recipient), Option.some),
    onSome: (initiation) => Effect.succeed(Option.fromNullable(initiation.conversationId)),
  });

  yield* Effect.transposeMapOption(conversationId, (id) =>
    announcePrivateReply({ ...recipient, conversationId: id }),
  );

  return yield* validateTiptapDocument({
    type: "comments",
    document: documentNode([
      paragraphNode(privateReplyPointerLine({ id: askerMemberId, name: recipient.askerName })),
    ]),
  }).pipe(Effect.orDie);
});
