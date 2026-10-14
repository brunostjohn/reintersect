import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { FABIA_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { seedChatConversation } from "#publicLinks/snapshot/chatTestFixtures";
import { seedChatConversationLink, seedChatMessageLink } from "./chatLinkFixtures";
import { resolveLiveLink } from "./liveness";
import { createPublicLinksTestLayer } from "./testFixtures";

const UNAVAILABLE = Exit.fail(new PublicLinkUnavailableError());

const resolvedExit = (token: string) =>
  resolveLiveLink(token).pipe(
    Effect.map(({ id }) => id),
    Effect.exit,
  );

const connectCircle = Effect.fn("test.connectCircle")(function* (teamId: string) {
  const db = yield* PrismaService;

  yield* db.teamConnection.create({
    data: {
      peers: {
        create: {
          kind: "reintersect",
          role: "host",
          status: "active",
          teamId,
          displayName: "Reintersect",
        },
      },
    },
  });
});

describe("chat message link liveness", () => {
  it.scoped(
    "stays live for a circle member and stops once the sharer leaves the circle",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, linkId, teamId } = yield* seedChatMessageLink();
      const live = yield* resolvedExit(token);

      yield* db.teamMember.deleteMany({ where: { teamId, memberId: FABIA_MEMBER_ID } });

      const left = yield* resolvedExit(token);

      expect(live).toStrictEqual(Exit.succeed(linkId));
      expect(left).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops once its circle turns external or is connected to another workspace",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const external = yield* seedChatMessageLink();
      const connected = yield* seedChatMessageLink();

      yield* db.team.update({ where: { id: external.teamId }, data: { external: true } });
      yield* connectCircle(connected.teamId);

      expect(yield* resolvedExit(external.token)).toStrictEqual(UNAVAILABLE);
      expect(yield* resolvedExit(connected.token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops once the message turns internal or is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const internal = yield* seedChatMessageLink();
      const deleted = yield* seedChatMessageLink();

      yield* db.teamMessageBoardPostComment.update({
        where: { id: internal.messageId },
        data: { internal: true },
      });
      yield* db.teamMessageBoardPostComment.delete({ where: { id: deleted.messageId } });

      expect(yield* resolvedExit(internal.token)).toStrictEqual(UNAVAILABLE);
      expect(yield* resolvedExit(deleted.token)).toStrictEqual(UNAVAILABLE);
      expect(yield* db.publicLink.findUnique({ where: { id: deleted.linkId } })).toBeNull();
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops once the thread the message sits under turns internal",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, linkId, messageId, targetId } = yield* seedChatMessageLink();

      yield* db.teamMessageBoardPostComment.update({
        where: { id: messageId },
        data: { repliesToId: targetId },
      });

      const threaded = yield* resolvedExit(token);

      yield* db.teamMessageBoardPostComment.update({
        where: { id: targetId },
        data: { internal: true },
      });

      expect(threaded).toStrictEqual(Exit.succeed(linkId));
      expect(yield* resolvedExit(token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});

describe("chat conversation link liveness", () => {
  it.scoped(
    "stays live for either shape and stops once the sharer leaves the circle",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const whole = yield* seedChatConversationLink("whole");
      const outcome = yield* seedChatConversationLink("outcome");
      const live = yield* Effect.forEach([whole.token, outcome.token], resolvedExit);

      yield* db.teamMember.deleteMany({
        where: { teamId: { in: [whole.teamId, outcome.teamId] }, memberId: FABIA_MEMBER_ID },
      });

      const left = yield* Effect.forEach([whole.token, outcome.token], resolvedExit);

      expect(live).toStrictEqual([Exit.succeed(whole.linkId), Exit.succeed(outcome.linkId)]);
      expect(left).toStrictEqual([UNAVAILABLE, UNAVAILABLE]);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops in a connected circle and once the conversation is deleted",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const connected = yield* seedChatConversationLink();
      const deleted = yield* seedChatConversationLink();

      yield* connectCircle(connected.teamId);
      yield* db.teamMessageBoardPost.delete({ where: { id: deleted.postId } });

      expect(yield* resolvedExit(connected.token)).toStrictEqual(UNAVAILABLE);
      expect(yield* resolvedExit(deleted.token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops an outcome link once none of the conversation's messages can be shown",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, linkId, questionId, answerId } = yield* seedChatConversationLink("outcome");

      yield* db.teamMessageBoardPostComment.update({
        where: { id: questionId },
        data: { internal: true },
      });

      const oneLeft = yield* resolvedExit(token);

      yield* db.teamMessageBoardPostComment.delete({ where: { id: answerId } });

      const noneLeft = yield* resolvedExit(token);

      expect(oneLeft).toStrictEqual(Exit.succeed(linkId));
      expect(noneLeft).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops either shape once the conversation is merged into another",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const whole = yield* seedChatConversationLink("whole");
      const outcome = yield* seedChatConversationLink("outcome");

      yield* Effect.forEach([whole, outcome], ({ teamId, postId }) =>
        Effect.flatMap(
          seedChatConversation({ teamId, title: "Pricing", createdAt: minutesAfterBase(6) }),
          (target) =>
            db.teamMessageBoardPost.update({
              where: { id: postId },
              data: { mergedIntoPostId: target },
            }),
        ),
      );

      expect(yield* Effect.forEach([whole.token, outcome.token], resolvedExit)).toStrictEqual([
        UNAVAILABLE,
        UNAVAILABLE,
      ]);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "keeps the link live when the conversation's Decision is removed",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, linkId, postId } = yield* seedChatConversationLink("outcome");

      yield* db.teamMessageBoardPost.update({
        where: { id: postId },
        data: { currentDecisionId: null },
      });

      expect(yield* resolvedExit(token)).toStrictEqual(Exit.succeed(linkId));
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});

describe("decision link liveness on a conversation Reintersect made", () => {
  it.scoped(
    "stays live while a message can be shown and stops once none can",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { teamId, postId, decisionId, questionId, answerId } =
        yield* seedChatConversationLink("whole");
      const token = yield* generateShareToken;
      const link = yield* db.publicLink.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          kind: "decision",
          token,
          teamId,
          postId,
          decisionId,
          title: "Ship on Thursday",
          createdById: FABIA_MEMBER_ID,
          snapshotAt: minutesAfterBase(5),
        },
      });
      const live = yield* resolvedExit(token);

      yield* db.teamMessageBoardPostComment.deleteMany({
        where: { id: { in: [questionId, answerId] } },
      });

      const nothingLeft = yield* resolvedExit(token);

      expect(live).toStrictEqual(Exit.succeed(link.id));
      expect(nothingLeft).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});

describe("chat link liveness and the workspace", () => {
  it.scoped(
    "stops every chat link once an admin switches public links off",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const message = yield* seedChatMessageLink();
      const conversation = yield* seedChatConversationLink();

      yield* db.organization.update({
        where: { id: REINTERSECT_ORG_ID },
        data: { publicLinksEnabled: false },
      });

      expect(yield* resolvedExit(message.token)).toStrictEqual(UNAVAILABLE);
      expect(yield* resolvedExit(conversation.token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops every chat link once its sharer is deactivated",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const message = yield* seedChatMessageLink();
      const conversation = yield* seedChatConversationLink();

      yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

      expect(yield* resolvedExit(message.token)).toStrictEqual(UNAVAILABLE);
      expect(yield* resolvedExit(conversation.token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
