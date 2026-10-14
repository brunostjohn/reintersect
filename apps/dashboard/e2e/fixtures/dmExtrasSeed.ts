import type {
  DmMoveRequestStatus,
  FollowUpKind,
  FollowUpStatus,
  MemberPromiseStatus,
} from "@reintersect/database/generatedClient";
import type { DmPairMemberIds, SeededDmMessage } from "$e2e/fixtures/dmSeed";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  type DmMovePreview,
  type DmSystemData,
  dmPairOf,
  EMPTY_DM_DOCUMENT,
} from "@reintersect/zero/mutations";
import { Array, Effect, Option } from "effect";
import { type TestCircle, TestRuntime } from "$e2e/fixtures/db";
import { shortId } from "$e2e/fixtures/shortId";

const SEED_EXTRACTOR_VERSION = "e2e";
const SEED_CONFIDENCE = 0.95;

interface PromiseChatSource {
  messageId: string;
  teamId: string;
  postId?: string;
}

interface CreateMemberPromiseOptions {
  counterpartMemberIds: readonly string[];
  organizationId: string;
  ownerMemberId: string;
  chat?: PromiseChatSource;
  dmMessageId?: string;
  dueAt?: Date;
  status?: MemberPromiseStatus;
  statusChangedByMemberId?: string;
  text?: string;
}

export const createMemberPromise = async ({
  counterpartMemberIds,
  organizationId,
  ownerMemberId,
  chat,
  dmMessageId,
  dueAt,
  status = "open",
  statusChangedByMemberId,
  text = `Send the notes ${shortId()}`,
}: CreateMemberPromiseOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const pair = Option.map(
      Option.filter(Array.head(counterpartMemberIds), () => chat === undefined),
      (counterpartMemberId) => dmPairOf(ownerMemberId, counterpartMemberId),
    );
    const closed = status !== "open";
    const promise = yield* db.memberPromise.create({
      data: {
        id: createId(),
        organizationId,
        ownerMemberId,
        text,
        dueAt,
        source: chat === undefined ? "dm" : "circleChat",
        sourceKey: `e2e:${createId()}`,
        dmMessageId,
        chatMessageId: chat?.messageId,
        teamId: chat?.teamId,
        postId: chat?.postId,
        pairMemberAId: Option.getOrNull(Option.map(pair, ({ memberAId }) => memberAId)),
        pairMemberBId: Option.getOrNull(Option.map(pair, ({ memberBId }) => memberBId)),
        status,
        statusChangedAt: closed ? new Date() : null,
        statusChangedById: closed ? (statusChangedByMemberId ?? ownerMemberId) : null,
        confidence: SEED_CONFIDENCE,
        extractorVersion: SEED_EXTRACTOR_VERSION,
        counterparts: {
          create: Array.map(counterpartMemberIds, (memberId) => ({ id: createId(), memberId })),
        },
      },
    });

    return {
      deletePromise: () =>
        db.memberPromise.deleteMany({ where: { id: promise.id } }).pipe(TestRuntime.runPromise),
      getStatus: () =>
        db.memberPromise
          .findUniqueOrThrow({ where: { id: promise.id }, select: { status: true } })
          .pipe(TestRuntime.runPromise),
      id: promise.id,
      text,
    };
  }).pipe(TestRuntime.runPromise);

interface DmPairAgreedSeed {
  statement: string;
  agreedAt?: Date;
  evidenceMessageIds?: readonly string[];
  messageId?: string;
}

interface DmPairWaitingSeed {
  onMemberIds: readonly string[];
  evidenceMessageIds?: readonly string[];
  since?: Date;
}

interface CreateDmPairStateOptions {
  memberIds: DmPairMemberIds;
  organizationId: string;
  agreed?: DmPairAgreedSeed;
  waiting?: DmPairWaitingSeed;
}

export const createDmPairState = async ({
  memberIds: [left, right],
  organizationId,
  agreed,
  waiting,
}: CreateDmPairStateOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const pair = dmPairOf(left, right);
    const now = new Date();
    const state = {
      organizationId,
      waitingOnMemberIds: [...(waiting?.onMemberIds ?? [])],
      waitingEvidenceMessageIds: [...(waiting?.evidenceMessageIds ?? [])],
      waitingSince: waiting === undefined ? null : (waiting.since ?? now),
      agreedStatement: agreed?.statement ?? null,
      agreedMessageId: agreed?.messageId ?? null,
      agreedEvidenceMessageIds: [...(agreed?.evidenceMessageIds ?? [])],
      agreedAt: agreed === undefined ? null : (agreed.agreedAt ?? now),
      agreedClearedAt: null,
      structuredAt: now,
    };

    const row = yield* db.dmPairState.upsert({
      where: { memberAId_memberBId: pair },
      create: { id: createId(), ...pair, ...state },
      update: { ...state, revision: { increment: 1 } },
    });

    return {
      deletePairState: () =>
        db.dmPairState.deleteMany({ where: { id: row.id } }).pipe(TestRuntime.runPromise),
      id: row.id,
      ...pair,
    };
  }).pipe(TestRuntime.runPromise);

interface FollowUpChatSource {
  messageId: string;
  teamId: string;
}

interface CreateFollowUpOptions {
  dueAt: Date;
  memberId: string;
  organizationId: string;
  chat?: FollowUpChatSource;
  dmMessageId?: string;
  kind?: FollowUpKind;
  partnerMemberId?: string;
  status?: FollowUpStatus;
}

export const createFollowUp = async ({
  dueAt,
  memberId,
  organizationId,
  chat,
  dmMessageId,
  kind = "remindMe",
  partnerMemberId,
  status = "pending",
}: CreateFollowUpOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const followUp = yield* db.followUp.create({
      data: {
        id: createId(),
        organizationId,
        memberId,
        kind,
        dmMessageId,
        chatMessageId: chat?.messageId,
        partnerMemberId,
        teamId: chat?.teamId,
        dueAt,
        status,
        firedAt: status === "fired" ? new Date() : null,
        closedAt: status === "answered" || status === "cancelled" ? new Date() : null,
      },
    });

    return {
      deleteFollowUp: () =>
        db.followUp.deleteMany({ where: { id: followUp.id } }).pipe(TestRuntime.runPromise),
      getStatus: () =>
        db.followUp
          .findUniqueOrThrow({ where: { id: followUp.id }, select: { status: true } })
          .pipe(TestRuntime.runPromise),
      id: followUp.id,
    };
  }).pipe(TestRuntime.runPromise);

interface CreateDmMoveRequestOptions {
  circle: Pick<TestCircle, "id">;
  messages: readonly SeededDmMessage[];
  organizationId: string;
  partnerMemberId: string;
  requesterMemberId: string;
  status?: Exclude<DmMoveRequestStatus, "approved">;
  title?: string;
}

export const createDmMoveRequest = async ({
  circle,
  messages,
  organizationId,
  partnerMemberId,
  requesterMemberId,
  status = "pending",
  title = `Offsite dates ${shortId()}`,
}: CreateDmMoveRequestOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const id = createId();
    const systemMessageId = createId();
    const createdAt = new Date();
    const preview: DmMovePreview = Array.map(messages, (message) => ({
      messageId: message.id,
      authorMemberId: message.fromMemberId,
      createdAt: message.sentAt.getTime(),
      text: message.text,
    }));
    const systemData: DmSystemData = {
      type: "moveRequest",
      moveRequestId: id,
      teamId: circle.id,
      messageCount: messages.length,
    };
    const directions = [
      { fromMemberId: requesterMemberId, toMemberId: partnerMemberId, unreadStep: 1 },
      { fromMemberId: partnerMemberId, toMemberId: requesterMemberId, unreadStep: 0 },
    ];

    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.dmMoveRequest.create({
          data: {
            id,
            organizationId,
            requesterMemberId,
            partnerMemberId,
            teamId: circle.id,
            messageIds: Array.map(messages, (message) => message.id),
            title,
            preview: [...preview],
            status,
            decidedAt: status === "pending" ? null : createdAt,
            createdAt,
          },
        });
        yield* db.memberChatMessage.create({
          data: {
            id: systemMessageId,
            content: EMPTY_DM_DOCUMENT,
            kind: "system",
            systemData,
            createdAt,
            updatedAt: createdAt,
            fromMemberId: requesterMemberId,
            toMemberId: partnerMemberId,
          },
        });
        yield* Effect.forEach(
          directions,
          ({ fromMemberId, toMemberId, unreadStep }) =>
            db.memberChatConversation.upsert({
              where: { fromMemberId_toMemberId: { fromMemberId, toMemberId } },
              create: {
                id: createId(),
                fromMemberId,
                toMemberId,
                eventCount: 1,
                messageCount: 1,
                unreadCount: unreadStep,
              },
              update: {
                eventCount: { increment: 1 },
                messageCount: { increment: 1 },
                unreadCount: { increment: unreadStep },
              },
            }),
          { discard: true },
        );
      }),
    );

    return {
      deleteMoveRequest: () =>
        db.dmMoveRequest.deleteMany({ where: { id } }).pipe(TestRuntime.runPromise),
      getStatus: () =>
        db.dmMoveRequest
          .findUniqueOrThrow({ where: { id }, select: { status: true, postId: true } })
          .pipe(TestRuntime.runPromise),
      id,
      systemMessageId,
      title,
    };
  }).pipe(TestRuntime.runPromise);
