import type {
  CircleStatusState,
  ConversationChangeSource,
  ConversationPhase,
} from "@reintersect/database/generatedClient";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { createPost, type TestCircle, TestRuntime } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";

interface CreateCircleStatusOptions {
  circle: Pick<TestCircle, "id">;
  phase: ConversationPhase;
  label?: string;
  icon?: string;
  position?: number;
  reviewedByMemberId?: string;
  state?: CircleStatusState;
}

export const createCircleStatus = async ({
  circle,
  phase,
  label = `E2E status ${shortId()}`,
  icon,
  position = 0,
  reviewedByMemberId,
  state = "active",
}: CreateCircleStatusOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const status = yield* db.circleStatus.create({
      data: {
        id: createId(),
        teamId: circle.id,
        phase,
        label,
        icon,
        position,
        state,
        reviewedByMemberId,
        reviewedAt: reviewedByMemberId === undefined ? undefined : new Date(),
      },
    });

    return { id: status.id, label: status.label, phase: status.phase, state: status.state };
  }).pipe(TestRuntime.runPromise);

export interface ChatConversation {
  id: string;
  title: string;
  url: string;
}

export interface ChatConversationCardSeed {
  phase: ConversationPhase;
  agreedMessageId?: string;
  agreedStatement?: string;
  changedAt?: Date;
  changedByMemberId?: string;
  circleStatusId?: string;
  source?: ConversationChangeSource;
  waitingOnMemberIds?: readonly string[];
  waitingWhy?: string;
  whereStands?: string;
  why?: string;
}

interface SetChatConversationCardOptions {
  card: ChatConversationCardSeed;
  circle: Pick<TestCircle, "id">;
  conversation: Pick<ChatConversation, "id">;
}

export const setChatConversationCard = async ({
  card,
  circle,
  conversation,
}: SetChatConversationCardOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const changedAt = card.changedAt ?? new Date();
    const source = card.source ?? "machine";
    const circleStatusId = card.circleStatusId ?? null;
    const waitingOnMemberIds = card.phase === "waiting" ? [...(card.waitingOnMemberIds ?? [])] : [];
    const agreement =
      card.phase === "agreed"
        ? {
            agreedStatement: card.agreedStatement ?? null,
            agreedMessageId: card.agreedMessageId ?? null,
            agreedAt: changedAt,
          }
        : { agreedStatement: null, agreedMessageId: null, agreedAt: null };
    const cardState = {
      phase: card.phase,
      phaseSource: source,
      phaseChangedAt: changedAt,
      circleStatusId,
      whereStands: card.whereStands ?? null,
      waitingWhy: card.waitingWhy ?? null,
      ...agreement,
    };
    const change = {
      teamId: circle.id,
      postId: conversation.id,
      toPhase: card.phase,
      toStatusId: circleStatusId,
      source,
      actorMemberId: card.changedByMemberId ?? null,
      why: card.why ?? null,
      waitingOnMemberIds,
      evidenceAt: changedAt,
      createdAt: changedAt,
    };

    yield* db.$transaction(
      Effect.gen(function* () {
        const before = yield* db.conversationCard.findUniqueOrThrow({
          where: { id: conversation.id },
          select: { phase: true, circleStatusId: true },
        });

        yield* db.conversationCard.update({
          where: { id: conversation.id },
          data: { ...cardState, revision: { increment: 1 } },
        });
        yield* db.conversationStatusChange.create({
          data: {
            id: createId(),
            fromPhase: before.phase,
            fromStatusId: before.circleStatusId,
            ...change,
          },
        });
        yield* db.conversationMember.updateMany({
          where: { postId: conversation.id, waitingOn: true },
          data: { waitingOn: false, waitingSince: null },
        });
        yield* Effect.forEach(
          waitingOnMemberIds,
          (memberId) =>
            db.conversationMember.upsert({
              where: { postId_memberId: { postId: conversation.id, memberId } },
              create: {
                id: `${conversation.id}_${memberId}`,
                teamId: circle.id,
                postId: conversation.id,
                memberId,
                waitingOn: true,
                waitingSince: changedAt,
              },
              update: { waitingOn: true, waitingSince: changedAt },
            }),
          { discard: true },
        );
      }),
    );

    return { conversationId: conversation.id, phase: card.phase };
  }).pipe(TestRuntime.runPromise);

interface CreateChatConversationOptions {
  authorMemberId: string;
  circle: Pick<TestCircle, "id" | "slug">;
  card?: ChatConversationCardSeed;
  title?: string;
}

export const createChatConversation = async ({
  authorMemberId,
  circle,
  card,
  title = `E2E conversation ${shortId()}`,
}: CreateChatConversationOptions): Promise<ChatConversation> => {
  const post = await createPost({ authorMemberId, circle, title });
  const conversation = { id: post.id, title: post.title, url: post.url };

  if (card !== undefined) await setChatConversationCard({ card, circle, conversation });

  return conversation;
};

interface CreateChatFileOptions {
  circle: Pick<TestCircle, "id">;
  commentId: string;
  fileName: string;
  memberId: string;
}

export const createChatFile = async ({
  circle,
  commentId,
  fileName,
  memberId,
}: CreateChatFileOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const file = yield* db.fileUpload.create({
      data: {
        id: createId(),
        bucket: "e2e-fixtures",
        commentId,
        fileName,
        fileSize: 24_576,
        memberId,
        mimeType: "application/pdf",
        objectUrl: `e2e/circle-chat/${fileName}`,
        status: "Uploaded",
        teamId: circle.id,
      },
    });

    return {
      deleteFile: () =>
        db.fileUpload.deleteMany({ where: { id: file.id } }).pipe(TestRuntime.runPromise),
      fileName: file.fileName,
      id: file.id,
    };
  }).pipe(TestRuntime.runPromise);

export const getChatMessage = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: { id: messageId },
      select: {
        filing: true,
        postId: true,
        replyToMessageId: true,
        streamEntry: { select: { kind: true } },
        teamId: true,
      },
    });
  }).pipe(TestRuntime.runPromise);

export const getPostReplies = (postId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.teamMessageBoardPostComment.findMany({
      where: { postId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        filing: true,
        streamEntry: { select: { kind: true } },
        teamId: true,
      },
    });
  }).pipe(TestRuntime.runPromise);
