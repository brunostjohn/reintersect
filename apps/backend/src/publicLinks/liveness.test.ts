import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { generateShareToken } from "@reintersect/effect/calls";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { Effect, Exit } from "effect";
import { seedDecision } from "#__test__/index";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase, seedPost } from "#connect/viewTestFixtures";
import { resolveLiveLink } from "./liveness";
import { createPublicLinksTestLayer, seedPostLink } from "./testFixtures";

const UNAVAILABLE = Exit.fail(new PublicLinkUnavailableError());

const resolvedExit = (token: string) =>
  resolveLiveLink(token).pipe(
    Effect.map(({ id }) => id),
    Effect.exit,
  );

const seedDecisionLink = Effect.gen(function* () {
  const db = yield* PrismaService;

  const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
  const post = yield* seedPost({
    teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Pricing",
    createdAt: minutesAfterBase(0),
  });
  const token = yield* generateShareToken;
  const link = yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "decision",
      token,
      teamId,
      postId: post.id,
      title: "Pricing",
      createdById: FABIA_MEMBER_ID,
      snapshotAt: minutesAfterBase(1),
    },
  });

  return { token, linkId: link.id, postId: post.id };
});

interface SeedChatLinkOptions {
  readonly ownerId: string;
  readonly sharerId: string;
}

const seedChatLink = Effect.fn("test.seedChatLink")(function* ({
  ownerId,
  sharerId,
}: SeedChatLinkOptions) {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.create({
    data: { memberId: ownerId, organizationId: REINTERSECT_ORG_ID, title: "Research" },
  });
  const token = yield* generateShareToken;
  const link = yield* db.publicLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      kind: "agentChat",
      token,
      agentConversationId: conversation.id,
      title: "Research",
      createdById: sharerId,
      snapshotAt: minutesAfterBase(1),
    },
  });

  return { token, linkId: link.id, conversationId: conversation.id };
});

describe("public link liveness", () => {
  it.scoped(
    "keeps a post link live until its circle turns external or its sharer is deactivated",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const external = yield* seedPostLink();
      const deactivated = yield* seedPostLink();
      const live = yield* resolvedExit(external.token);

      yield* db.team.update({ where: { id: external.teamId }, data: { external: true } });

      const afterExternal = yield* resolvedExit(external.token);

      yield* db.member.update({ where: { id: FABIA_MEMBER_ID }, data: { deactivated: true } });

      const afterDeactivation = yield* resolvedExit(deactivated.token);

      expect(live).toStrictEqual(Exit.succeed(external.linkId));
      expect(afterExternal).toStrictEqual(UNAVAILABLE);
      expect(afterDeactivation).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops a post link once its circle is connected to another workspace",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const { token, linkId, teamId } = yield* seedPostLink();
      const live = yield* resolvedExit(token);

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

      const connected = yield* resolvedExit(token);

      expect(live).toStrictEqual(Exit.succeed(linkId));
      expect(connected).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "keeps a decision link live only while its post has a current decision",
    Effect.fn(function* () {
      const { token, linkId, postId } = yield* seedDecisionLink;

      const removed = yield* resolvedExit(token);

      yield* seedDecision({ postId, titleText: "Annual plans only" });

      const current = yield* resolvedExit(token);

      expect(removed).toStrictEqual(UNAVAILABLE);
      expect(current).toStrictEqual(Exit.succeed(linkId));
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "keeps a chat link live only for its owner while the chat exists",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const owned = yield* seedChatLink({ ownerId: FABIA_MEMBER_ID, sharerId: FABIA_MEMBER_ID });
      const borrowed = yield* seedChatLink({ ownerId: BRUNO_MEMBER_ID, sharerId: FABIA_MEMBER_ID });
      const live = yield* resolvedExit(owned.token);
      const notOwner = yield* resolvedExit(borrowed.token);

      yield* db.memberAgentConversation.update({
        where: { id: owned.conversationId },
        data: { deletedAt: new Date() },
      });

      const deleted = yield* resolvedExit(owned.token);

      expect(live).toStrictEqual(Exit.succeed(owned.linkId));
      expect(notOwner).toStrictEqual(UNAVAILABLE);
      expect(deleted).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "refuses a malformed token without a lookup",
    Effect.fn(function* () {
      const exit = yield* resolvedExit("short");

      expect(exit).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
