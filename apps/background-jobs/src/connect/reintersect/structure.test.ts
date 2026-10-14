import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { SANDBOX_ORG_ID } from "@reintersect/database/seedIds";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Array, Effect } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import {
  conversationCopyId,
  structureCorrectionId,
  targetCircleStatusId,
} from "#connect/reintersect/structureIds";
import {
  applyDelivery,
  applyToGuest,
  GUEST_MEMBER_ID,
  GUEST_PEER_ID,
  GUEST_TEAM_ID,
  guestMirrorOf,
  HOST_PEER_ID,
  HOST_TEAM_ID,
  minutesAgo,
  reintersectChatApplyLayer,
  scheduledJobs,
  seedConnectedCircles,
  sendSourceMessage,
  structureDeliveryFor,
} from "#connect/reintersect/testFixtures";
import { ApplyOutcome } from "#connect/types";

const CONVERSATION_ID = "structure-host-conversation";

const seedStructure = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* seedConnectedCircles;
  yield* ensureAgentActor;
  yield* db.member.update({ where: { id: GUEST_MEMBER_ID }, data: { role: "owner" } });

  const sent = yield* sendSourceMessage({ text: "Ship Thursday?", createdAt: minutesAgo(5) });

  yield* applyToGuest(sent.commentId, "insert");
  yield* db.teamMessageBoardPost.create({
    data: {
      id: CONVERSATION_ID,
      teamId: HOST_TEAM_ID,
      authorId: CIRCLE_AGENT_ACTOR_ID,
      title: textDocument(""),
      content: textDocument(""),
      aiGeneratedTitle: "Thursday ship date",
      fromChat: true,
    },
  });
  yield* db.conversationCard.create({
    data: { id: CONVERSATION_ID, teamId: HOST_TEAM_ID, titleText: "Thursday ship date" },
  });

  return sent.commentId;
});

const fileOnHost = (messageId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.update({
      where: { id: messageId },
      data: { postId: CONVERSATION_ID, filing: "machine" },
    }),
  );

const applyStructure = (sourceRowId: string, objectKind: "card" | "filing" | "circleStatus") =>
  Effect.flatMap(
    structureDeliveryFor({ sourceRowId, objectKind, targetPeerId: GUEST_PEER_ID }),
    applyDelivery,
  );

const applyStructureToHost = (
  sourceRowId: string,
  objectKind: "card" | "filing" | "circleStatus",
) =>
  Effect.flatMap(
    structureDeliveryFor({ sourceRowId, objectKind, targetPeerId: HOST_PEER_ID }),
    applyDelivery,
  );

const guestCopy = (messageId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const { replica } = yield* guestMirrorOf(messageId);

    return yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
      where: { id: replica.commentId ?? "" },
      select: { id: true, postId: true, filing: true },
    });
  });

const guestConversationId = Effect.gen(function* () {
  const { object } = yield* guestMirrorOf(CONVERSATION_ID);

  return conversationCopyId(object.id, GUEST_PEER_ID);
});

describe("one shared set of conversations: host to guest", () => {
  it.effect("files a crossing message into a copy of the host's conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const messageId = yield* seedStructure;

      yield* fileOnHost(messageId);

      expect(yield* applyStructure(messageId, "filing")).toEqual(ApplyOutcome.delivered());

      const postId = yield* guestConversationId;
      const conversation = yield* db.teamMessageBoardPost.findUniqueOrThrow({
        where: { id: postId },
        select: { teamId: true, fromChat: true, card: { select: { titleText: true } } },
      });

      expect(conversation).toEqual({
        teamId: GUEST_TEAM_ID,
        fromChat: true,
        card: { titleText: "Thursday ship date" },
      });
      expect(yield* guestCopy(messageId)).toMatchObject({ postId, filing: "machine" });
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("sends the guest's conversation burst when the host first files a message", () =>
    Effect.gen(function* () {
      const messageId = yield* seedStructure;

      yield* fileOnHost(messageId);
      yield* applyStructure(messageId, "filing");

      const copy = yield* guestCopy(messageId);
      const bursts = Array.filter(
        yield* scheduledJobs,
        ({ jobId, idempotencyKey }) =>
          jobId === "create-comment-notifications" && idempotencyKey === `connect-filed-${copy.id}`,
      );

      expect(Array.map(bursts, ({ payload }) => payload)).toEqual([
        { actorId: expect.any(String), commentId: copy.id, mentionedMemberIds: [] },
      ]);

      yield* applyStructure(messageId, "filing");

      expect(
        Array.filter(
          yield* scheduledJobs,
          ({ idempotencyKey }) => idempotencyKey === `connect-filed-${copy.id}`,
        ),
      ).toHaveLength(1);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("applies a replayed filing once", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const messageId = yield* seedStructure;

      yield* fileOnHost(messageId);

      const delivery = yield* structureDeliveryFor({
        sourceRowId: messageId,
        objectKind: "filing",
        targetPeerId: GUEST_PEER_ID,
      });

      expect(yield* applyDelivery(delivery)).toEqual(ApplyOutcome.delivered());
      expect(yield* applyDelivery(delivery)).toEqual(ApplyOutcome.delivered());
      expect(
        yield* db.teamMessageBoardPost.count({ where: { teamId: GUEST_TEAM_ID, fromChat: true } }),
      ).toBe(1);
      expect(
        yield* db.teamMessageBoardPostEvent.count({
          where: { rootPostId: yield* guestConversationId },
        }),
      ).toBe(1);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("mirrors the card, its status history and the circle's statuses", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const messageId = yield* seedStructure;

      yield* fileOnHost(messageId);
      yield* applyStructure(messageId, "filing");

      const status = yield* db.circleStatus.create({
        data: { teamId: HOST_TEAM_ID, phase: "doing", label: "In review", state: "active" },
      });

      expect(yield* applyStructure(status.id, "circleStatus")).toEqual(ApplyOutcome.delivered());

      yield* db.conversationCard.update({
        where: { id: CONVERSATION_ID },
        data: {
          phase: "agreed",
          circleStatusId: status.id,
          whereStands: "Shipping Thursday",
          agreedStatement: "Ship on Thursday",
          agreedMessageId: messageId,
        },
      });
      yield* db.conversationStatusChange.create({
        data: {
          teamId: HOST_TEAM_ID,
          postId: CONVERSATION_ID,
          fromPhase: "discussing",
          toPhase: "agreed",
          source: "machine",
          why: "Everyone said yes",
          whyMessageId: messageId,
          evidenceAt: minutesAgo(1),
        },
      });

      expect(yield* applyStructure(CONVERSATION_ID, "card")).toEqual(ApplyOutcome.delivered());

      const postId = yield* guestConversationId;
      const copy = yield* guestCopy(messageId);
      const guestStatusId = targetCircleStatusId({
        sourceStatusId: status.id,
        sourcePeerId: HOST_PEER_ID,
        targetPeerId: GUEST_PEER_ID,
        targetStatusIds: [],
      });
      const card = yield* db.conversationCard.findUniqueOrThrow({
        where: { id: postId },
        select: {
          phase: true,
          circleStatusId: true,
          whereStands: true,
          agreedStatement: true,
          agreedMessageId: true,
          statusChanges: { select: { toPhase: true, why: true, whyMessageId: true } },
        },
      });

      expect(
        yield* db.circleStatus.findUniqueOrThrow({ where: { id: guestStatusId } }),
      ).toMatchObject({ teamId: GUEST_TEAM_ID, label: "In review", phase: "doing" });
      expect(card).toEqual({
        phase: "agreed",
        circleStatusId: guestStatusId,
        whereStands: "Shipping Thursday",
        agreedStatement: "Ship on Thursday",
        agreedMessageId: copy.id,
        statusChanges: [{ toPhase: "agreed", why: "Everyone said yes", whyMessageId: copy.id }],
      });
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("leaves the board alone while the guest workspace has chat off", () =>
    Effect.gen(function* () {
      const messageId = yield* seedStructure;

      yield* fileOnHost(messageId);

      expect(yield* applyStructure(messageId, "filing")).toEqual(
        ApplyOutcome.skipped({ reason: "chat_structure_off" }),
      );
    }).pipe(
      Effect.provide(
        reintersectChatApplyLayer((organizationId) => organizationId !== SANDBOX_ORG_ID),
      ),
    ),
  );
});

describe("one shared set of conversations: a guest's correction", () => {
  it.effect("applies a guest's move on the host as a person's correction and sends it back", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const messageId = yield* seedStructure;

      yield* fileOnHost(messageId);
      yield* applyStructure(messageId, "filing");

      const copy = yield* guestCopy(messageId);

      yield* db.connectDelivery.updateMany({
        where: { targetPeerId: GUEST_PEER_ID, objectKind: "filing" },
        data: { state: "delivered" },
      });
      yield* db.teamMessageBoardPostComment.update({
        where: { id: copy.id },
        data: { postId: null, filing: "corrected" },
      });

      expect(yield* applyStructureToHost(copy.id, "filing")).toEqual(ApplyOutcome.delivered());

      const correction = yield* db.conversationCorrection.findUniqueOrThrow({
        where: {
          id: structureCorrectionId(
            (yield* structureDeliveryFor({
              sourceRowId: copy.id,
              objectKind: "filing",
              targetPeerId: HOST_PEER_ID,
            })).id,
            messageId,
          ),
        },
        select: { kind: true, actor: { select: { kind: true, sourcePeerId: true } } },
      });

      expect(
        yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: messageId },
          select: { postId: true, filing: true },
        }),
      ).toEqual({ postId: null, filing: "corrected" });
      expect(correction).toEqual({
        kind: "unfile",
        actor: { kind: "external", sourcePeerId: GUEST_PEER_ID },
      });
      expect(
        yield* db.connectDelivery.count({
          where: {
            sourcePeerId: HOST_PEER_ID,
            targetPeerId: GUEST_PEER_ID,
            objectKind: "filing",
            sourceRowId: messageId,
            state: "pending",
          },
        }),
      ).toBe(1);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("applies a guest's rename on the host and ignores a machine card write", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const messageId = yield* seedStructure;

      yield* fileOnHost(messageId);
      yield* applyStructure(messageId, "filing");

      const postId = yield* guestConversationId;

      yield* db.conversationCard.update({
        where: { id: postId },
        data: { titleText: "Launch email", titleSource: "person" },
      });

      expect(yield* applyStructureToHost(postId, "card")).toEqual(ApplyOutcome.delivered());
      expect(
        yield* db.conversationCard.findUniqueOrThrow({
          where: { id: CONVERSATION_ID },
          select: { titleText: true, titleSource: true },
        }),
      ).toEqual({ titleText: "Launch email", titleSource: "person" });
      expect(
        yield* db.conversationCorrection.count({
          where: { teamId: HOST_TEAM_ID, kind: "rename" },
        }),
      ).toBe(1);
      expect(yield* applyStructureToHost(postId, "card")).toEqual(
        ApplyOutcome.skipped({ reason: "unchanged" }),
      );
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );

  it.effect("carries a guest's new circle status to the host", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedStructure;

      const status = yield* db.circleStatus.create({
        data: { teamId: GUEST_TEAM_ID, phase: "waiting", label: "Blocked", state: "active" },
      });

      expect(yield* applyStructureToHost(status.id, "circleStatus")).toEqual(
        ApplyOutcome.delivered(),
      );

      const hostStatusId = targetCircleStatusId({
        sourceStatusId: status.id,
        sourcePeerId: GUEST_PEER_ID,
        targetPeerId: HOST_PEER_ID,
        targetStatusIds: [],
      });

      expect(
        yield* db.circleStatus.findUniqueOrThrow({ where: { id: hostStatusId } }),
      ).toMatchObject({ teamId: HOST_TEAM_ID, label: "Blocked" });
      expect(
        targetCircleStatusId({
          sourceStatusId: hostStatusId,
          sourcePeerId: HOST_PEER_ID,
          targetPeerId: GUEST_PEER_ID,
          targetStatusIds: [status.id],
        }),
      ).toBe(status.id);
    }).pipe(Effect.provide(reintersectChatApplyLayer())),
  );
});
