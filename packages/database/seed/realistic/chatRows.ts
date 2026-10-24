import type { Prisma } from "@reintersect/database/generatedClient";
import type { DocumentPerson } from "./document";
import type { ConversationPlan, FiledMessage, InstancePlan } from "./instancePlan";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/database/circleAgent";
import { chatPromotionRows, conversationMemberId } from "@reintersect/database/circleChat";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, HashMap, Option, Record } from "effect";
import { chatDocument, textDocument } from "./document";
import { messageUploads, uploadRow } from "./uploads";

export const entryId = ({ id, createdAt }: Pick<FiledMessage, "id" | "createdAt">) =>
  deterministicUlid(createdAt, id);

export const teamMemberId = (plan: InstancePlan, memberId: string) =>
  plan.context.id(`teammember:${plan.context.teamId}:${memberId}`);

const castPeople = (plan: InstancePlan): ReadonlyArray<DocumentPerson> =>
  Array.map(Record.values(plan.context.instance.cast), ({ memberId, firstName }) => ({
    memberId,
    firstName,
  }));

export const postIds = (plan: InstancePlan) =>
  HashMap.fromIterable(Array.map(plan.conversations, ({ key, postId }) => [key, postId] as const));

const date = (ms: number) => new Date(ms);

export const messageRows = (plan: InstancePlan) => {
  const present = HashMap.fromIterable(
    Array.map(plan.messages, (message) => [message.scriptId, message.id] as const),
  );
  const people = castPeople(plan);
  const keyedPosts = postIds(plan);

  return Array.map(plan.messages, (message) => {
    const uploads = Option.isSome(message.memberId) ? messageUploads(plan.context, message) : [];
    const postId = Option.flatMap(message.key, (key) => HashMap.get(keyedPosts, key));

    return {
      comment: {
        id: message.id,
        content: chatDocument({ text: message.text, people, uploads }),
        postId: Option.getOrNull(postId),
        teamId: plan.context.teamId,
        replyToMessageId: Option.getOrNull(
          Option.flatMap(message.replyToScriptId, (scriptId) => HashMap.get(present, scriptId)),
        ),
        filing: message.filing,
        createdAt: date(message.createdAt),
        updatedAt: date(Option.getOrElse(message.editedAt, () => message.createdAt)),
        editedAt: Option.getOrNull(Option.map(message.editedAt, date)),
        internal: false,
        authorId: message.actorId,
      } satisfies Prisma.TeamMessageBoardPostCommentCreateManyInput,
      entry: {
        id: entryId(message),
        teamId: plan.context.teamId,
        kind: "message",
        messageId: message.id,
        createdAt: date(message.createdAt),
      } satisfies Prisma.CircleStreamEntryCreateManyInput,
      filed: Option.map(postId, (rootPostId) => ({
        event: {
          id: entryId(message),
          kind: "reply",
          rootPostId,
          sortPath: entryId(message),
          replyId: message.id,
        } satisfies Prisma.TeamMessageBoardPostEventCreateManyInput,
        activity: {
          id: entryId(message),
          createdAt: date(message.createdAt),
          teamId: plan.context.teamId,
          postId: rootPostId,
          replyId: message.id,
          actorId: message.actorId,
        } satisfies Prisma.TeamMessageBoardActivityCreateManyInput,
      })),
      uploads: Array.map(uploads, (upload) =>
        uploadRow({ context: plan.context, message, upload }),
      ),
    };
  });
};

const emptyDocument = () => textDocument("");

const promotionRows = (plan: InstancePlan, conversation: ConversationPlan) =>
  Option.flatMap(conversation.promoted, (reply) =>
    Option.map(reply.memberId, (promotedByMemberId) => ({
      reply,
      ...chatPromotionRows({
        post: { id: conversation.postId, teamId: plan.context.teamId },
        eventId: entryId(reply),
        createdAt: date(reply.createdAt),
        promotedByMemberId,
      }),
    })),
  );

export const postRow = (plan: InstancePlan, conversation: ConversationPlan) => {
  const { card } = conversation;

  return {
    id: conversation.postId,
    title: card.titleSource === "person" ? textDocument(card.titleText) : emptyDocument(),
    content: emptyDocument(),
    aiGeneratedTitle:
      card.titleSource === "machine" && card.titleText !== "" ? card.titleText : null,
    teamId: plan.context.teamId,
    authorId: CIRCLE_AGENT_ACTOR_ID,
    createdAt: date(conversation.createdAt),
    updatedAt: date(card.lastMessageAt),
    fromChat: true,
    mergedIntoPostId: Option.getOrNull(
      Option.flatMap(conversation.mergedIntoKey, (key) => HashMap.get(postIds(plan), key)),
    ),
    ...Option.match(promotionRows(plan, conversation), {
      onNone: () => ({ promotedAt: null, promotedByMemberId: null }),
      onSome: ({ post }) => post,
    }),
  } satisfies Prisma.TeamMessageBoardPostCreateManyInput;
};

export const postCountsRow = ({ postId, messages, card }: ConversationPlan) =>
  ({
    id: postId,
    commentCount: messages.length,
    updatedAt: date(card.lastMessageAt),
  }) satisfies Prisma.TeamMessageBoardPostCountsCreateManyInput;

export const cardRow = (plan: InstancePlan, { postId, card }: ConversationPlan) =>
  ({
    id: postId,
    teamId: plan.context.teamId,
    titleText: card.titleText,
    titleSource: card.titleSource,
    phase: card.phase,
    phaseSource: card.phaseSource,
    phaseChangedAt: date(card.phaseChangedAt),
    whereStands: card.whereStands,
    lineShown: true,
    waitingWhy: card.waitingWhy,
    agreedStatement: card.agreedStatement,
    agreedMessageId: card.agreedMessageId,
    agreedEvidenceMessageIds: [...card.agreedEvidenceMessageIds],
    agreedAt: card.agreedAt === null ? null : date(card.agreedAt),
    agreedProposalScore: card.agreedProposalScore,
    engaged: true,
    openQuestions: [],
    lastMessageAt: date(card.lastMessageAt),
    revision: card.revision,
    createdAt: date(card.createdAt),
    updatedAt: date(Math.max(card.phaseChangedAt, card.lastMessageAt)),
  }) satisfies Prisma.ConversationCardCreateManyInput;

export const conversationMemberRows = (plan: InstancePlan, conversation: ConversationPlan) => {
  const authored = Array.groupBy(
    Array.filter(conversation.messages, ({ memberId }) => Option.isSome(memberId)),
    ({ memberId }) => Option.getOrElse(memberId, () => ""),
  );
  const waiting = HashMap.fromIterable(
    Array.map(conversation.card.waiting, ({ memberId, since }) => [memberId, since] as const),
  );
  const memberIds = Array.dedupe([...Record.keys(authored), ...HashMap.keys(waiting)]);

  return Array.map(memberIds, (memberId) => {
    const messages = authored[memberId] ?? [];
    const since = HashMap.get(waiting, memberId);

    return {
      id: conversationMemberId(conversation.postId, memberId),
      teamId: plan.context.teamId,
      postId: conversation.postId,
      memberId,
      participant: messages.length > 0,
      waitingOn: Option.isSome(since),
      waitingSince: Option.getOrNull(Option.map(since, date)),
      messageCount: messages.length,
      lastMessageAt: Array.match(messages, {
        onEmpty: () => null,
        onNonEmpty: (authoredMessages) => date(Array.lastNonEmpty(authoredMessages).createdAt),
      }),
      createdAt: date(conversation.createdAt),
      updatedAt: date(conversation.card.lastMessageAt),
    } satisfies Prisma.ConversationMemberCreateManyInput;
  });
};

export const statusChangeRows = (plan: InstancePlan, { postId, card }: ConversationPlan) =>
  Array.map(
    card.history,
    (change) =>
      ({
        id: change.id,
        teamId: plan.context.teamId,
        postId,
        fromPhase: change.fromPhase,
        toPhase: change.toPhase,
        source: change.source,
        actorMemberId: change.actorMemberId,
        why: change.why,
        waitingOnMemberIds: [...change.waitingOnMemberIds],
        evidenceAt: date(change.evidenceAt),
        createdAt: date(change.createdAt),
      }) satisfies Prisma.ConversationStatusChangeCreateManyInput,
  );

export const reactionRows = (plan: InstancePlan) => {
  const messageIds = HashMap.fromIterable(
    Array.map(plan.messages, ({ scriptId, id }) => [scriptId, id] as const),
  );

  return Array.filterMap(plan.reactions, (reaction) =>
    Option.map(HashMap.get(messageIds, reaction.messageScriptId), (commentId) => {
      const member = Option.fromNullable(plan.context.instance.cast[reaction.personId]);

      return {
        id: reaction.id,
        createdAt: date(reaction.createdAt),
        updatedAt: date(reaction.createdAt),
        createdByTeamMemberId: Option.getOrNull(
          Option.map(member, ({ memberId }) => teamMemberId(plan, memberId)),
        ),
        actorId: Option.isSome(member) ? null : CIRCLE_AGENT_ACTOR_ID,
        commentId,
        emoji: reaction.emoji,
      } satisfies Prisma.TeamMessageBoardPostCommentReactionCreateManyInput;
    }),
  );
};

export const feedEventRows = (plan: InstancePlan) =>
  Array.filterMap(plan.conversations, (conversation) =>
    Option.map(promotionRows(plan, conversation), ({ reply, feedEvent }) => ({
      ...feedEvent,
      activitySortPath: Array.reduce(
        Array.filter(conversation.sentReplies, ({ createdAt }) => createdAt >= reply.createdAt),
        feedEvent.activitySortPath,
        (latest, later) => (entryId(later) > latest ? entryId(later) : latest),
      ),
    })),
  );
