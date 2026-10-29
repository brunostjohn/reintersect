import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { seedConversation } from "@reintersect/zero/test";
import { Effect, Exit } from "effect";
import { StoryAccess } from "#collab/auth/access";
import { BRUNO_OWNER_FABIA_MEMBER, seedInternalCircle } from "#connect/testFixtures";
import { minutesAfterBase } from "#connect/viewTestFixtures";
import { resolveLiveLink } from "./liveness";
import { seedShareStory, seedStoryLink } from "./storyLinkFixtures";
import { createPublicLinksTestLayer } from "./testFixtures";

const UNAVAILABLE = Exit.fail(new PublicLinkUnavailableError());

const resolvedExit = (token: string) =>
  resolveLiveLink(token).pipe(
    Effect.map(({ id }) => id),
    Effect.exit,
  );

describe("resolveLiveLink for stories", () => {
  it.scoped(
    "keeps a workspace story link live until the story is merged or dismissed",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const dismissed = yield* seedShareStory();
      const merged = yield* seedShareStory();
      const into = yield* seedShareStory();
      const dismissedLink = yield* seedStoryLink({ storyId: dismissed.id });
      const mergedLink = yield* seedStoryLink({ storyId: merged.id });
      const live = yield* resolvedExit(dismissedLink.token);

      yield* db.story.update({ where: { id: dismissed.id }, data: { dismissedAt: new Date() } });
      yield* db.story.update({ where: { id: merged.id }, data: { mergedIntoStoryId: into.id } });

      expect(live).toStrictEqual(Exit.succeed(dismissedLink.linkId));
      expect(yield* resolvedExit(dismissedLink.token)).toStrictEqual(UNAVAILABLE);
      expect(yield* resolvedExit(mergedLink.token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops a circle story link once the sharer leaves the circle",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const access = yield* StoryAccess;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const story = yield* seedShareStory({ audienceKind: "circle", audienceTeamId: teamId });
      const { token, linkId } = yield* seedStoryLink({ storyId: story.id, teamId });
      const live = yield* resolvedExit(token);

      yield* db.teamMember.deleteMany({ where: { teamId, memberId: FABIA_MEMBER_ID } });
      yield* access.invalidateMember(FABIA_MEMBER_ID);

      expect(live).toStrictEqual(Exit.succeed(linkId));
      expect(yield* resolvedExit(token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "stops a circle story link once its circle turns external",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const teamId = yield* seedInternalCircle(BRUNO_OWNER_FABIA_MEMBER);
      const story = yield* seedShareStory({ audienceKind: "circle", audienceTeamId: teamId });
      const { token } = yield* seedStoryLink({ storyId: story.id, teamId });

      yield* db.team.update({ where: { id: teamId }, data: { external: true } });

      expect(yield* resolvedExit(token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "never serves a story between two people",
    Effect.fn(function* () {
      const story = yield* seedShareStory({
        audienceKind: "pair",
        audiencePairAId: BRUNO_MEMBER_ID,
        audiencePairBId: FABIA_MEMBER_ID,
      });
      const { token } = yield* seedStoryLink({ storyId: story.id });

      expect(yield* resolvedExit(token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "serves a story about one agent chat only while its owner is the one sharing it",
    Effect.fn(function* () {
      const db = yield* PrismaService;

      const conversationId = yield* seedConversation({
        memberId: FABIA_MEMBER_ID,
        lastMessageAt: minutesAfterBase(0),
      });

      yield* db.memberAgentConversation.update({
        where: { id: conversationId },
        data: { sharedWithMembers: { create: { memberId: BRUNO_MEMBER_ID, permission: "read" } } },
      });

      const owned = yield* seedShareStory({
        audienceKind: "agentChat",
        audienceAgentConversationId: conversationId,
      });
      const borrowed = yield* seedShareStory({
        audienceKind: "agentChat",
        audienceAgentConversationId: conversationId,
      });
      const ownedLink = yield* seedStoryLink({ storyId: owned.id });
      const borrowedLink = yield* seedStoryLink({
        storyId: borrowed.id,
        sharerId: BRUNO_MEMBER_ID,
      });

      expect(yield* resolvedExit(ownedLink.token)).toStrictEqual(Exit.succeed(ownedLink.linkId));
      expect(yield* resolvedExit(borrowedLink.token)).toStrictEqual(UNAVAILABLE);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
