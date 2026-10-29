import type { SessionCtx } from "#helpers/index";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Effect, Equal, Exit } from "effect";
import {
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  grantMemberShare,
  runMutator,
  seedConversation,
  storySeedMinute,
} from "#__test__/index";
import { publicLinkClientMutators } from "#mutations/index";

interface SeedShareableStoryOptions {
  readonly audienceKind?: "workspace" | "circle" | "pair" | "agentChat" | "member";
  readonly audienceTeamId?: string;
  readonly audiencePairAId?: string;
  readonly audiencePairBId?: string;
  readonly audienceAgentConversationId?: string;
  readonly dismissedAt?: Date;
  readonly docRevision?: number;
}

const seedShareableStory = Effect.fn("test.seedShareableStory")(function* ({
  audienceKind = "workspace",
  docRevision = 6,
  ...audience
}: SeedShareableStoryOptions = {}) {
  const db = yield* PrismaService;

  return yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind,
      createdByKind: "agent",
      title: "Mobile app",
      lastActivityAt: storySeedMinute(0),
      state: { create: { docRevision } },
      ...audience,
    },
  });
});

const share = (ctx: SessionCtx, storyId: string) => {
  const args = {
    id: createId(),
    kind: "story" as const,
    sourceId: storyId,
    includeReplies: true,
    token: createId(),
  };

  return runMutator(publicLinkClientMutators.create, { args, ctx }).pipe(Effect.as(args));
};

const shareExit = (ctx: SessionCtx, storyId: string) => share(ctx, storyId).pipe(Effect.exit);

const readLink = Effect.fn("test.readStoryLink")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.publicLink.findUnique({ where: { id } });
});

const refused = (reason: PublicLinkNotShareableError["reason"]) =>
  Exit.fail(new PublicLinkNotShareableError({ reason }));

describe("[zero.client] publicLinks.create for stories", () => {
  it.effect(
    "inserts a story link with its title and the document revision it froze",
    Effect.fn(
      function* () {
        const story = yield* seedShareableStory();
        const { id, token } = yield* share(BRUNO_CTX, story.id);

        expect(yield* readLink(id)).toMatchObject({
          kind: "story",
          token,
          storyId: story.id,
          teamId: null,
          postId: null,
          includeReplies: false,
          includePeople: false,
          title: "Mobile app",
          sourceCountAtSnapshot: 6,
          createdById: BRUNO_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "files a circle story's link under that circle",
    Effect.fn(
      function* () {
        const story = yield* seedShareableStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });
        const { id } = yield* share(BRUNO_CTX, story.id);

        expect(yield* readLink(id)).toMatchObject({ storyId: story.id, teamId: BRUNO_TEAM_ID });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "never shares a story between two people",
    Effect.fn(
      function* () {
        const story = yield* seedShareableStory({
          audienceKind: "pair",
          audiencePairAId: BRUNO_MEMBER_ID,
          audiencePairBId: FABIA_MEMBER_ID,
        });

        expect(Equal.equals(yield* shareExit(BRUNO_CTX, story.id), refused("pair_story"))).toBe(
          true,
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets only the chat's owner share a story about one agent chat",
    Effect.fn(
      function* () {
        const conversationId = yield* seedConversation({
          memberId: BRUNO_MEMBER_ID,
          lastMessageAt: storySeedMinute(0),
        });

        yield* grantMemberShare({ conversationId, memberId: FABIA_MEMBER_ID, permission: "read" });

        const story = yield* seedShareableStory({
          audienceKind: "agentChat",
          audienceAgentConversationId: conversationId,
        });

        expect(Equal.equals(yield* shareExit(FABIA_CTX, story.id), refused("not_owner"))).toBe(
          true,
        );

        const { id } = yield* share(BRUNO_CTX, story.id);

        expect(yield* readLink(id)).toMatchObject({ storyId: story.id });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a dismissed story and a story the sharer can't read",
    Effect.fn(
      function* () {
        const dismissed = yield* seedShareableStory({ dismissedAt: storySeedMinute(1) });
        const hidden = yield* seedShareableStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
        });

        expect(
          Equal.equals(yield* shareExit(BRUNO_CTX, dismissed.id), refused("story_closed")),
        ).toBe(true);
        expect(Equal.equals(yield* shareExit(FABIA_CTX, hidden.id), refused("no_story"))).toBe(
          true,
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps one link per story",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedShareableStory();
        const first = yield* share(BRUNO_CTX, story.id);

        yield* share(FABIA_CTX, story.id);

        const links = yield* db.publicLink.findMany({ where: { storyId: story.id } });

        expect(links.map(({ id }) => id)).toEqual([first.id]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] publicLinks.rotate and stop for stories", () => {
  it.effect(
    "rotates a story link to a new token and the current revision",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedShareableStory();
        const { id } = yield* share(BRUNO_CTX, story.id);

        yield* db.storyState.update({ where: { storyId: story.id }, data: { docRevision: 9 } });

        const token = createId();

        yield* runMutator(publicLinkClientMutators.rotate, {
          args: { id, includeReplies: false, token },
          ctx: FABIA_CTX,
        });

        expect(yield* readLink(id)).toMatchObject({
          token,
          storyId: story.id,
          sourceCountAtSnapshot: 9,
          createdById: FABIA_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a reader of the story stop its link",
    Effect.fn(
      function* () {
        const story = yield* seedShareableStory();
        const { id } = yield* share(BRUNO_CTX, story.id);

        yield* runMutator(publicLinkClientMutators.stop, { args: { id }, ctx: FABIA_CTX });

        expect(yield* readLink(id)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
