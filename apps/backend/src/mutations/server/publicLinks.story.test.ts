import type { SessionCtx } from "@reintersect/zero/helpers";
import type { UngatedStoryRead } from "#mutations/server/stories/testFixtures";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { StoredStoryPayloadSchema } from "@reintersect/background-jobs";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Composio } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Equal, Exit, Layer, Schema } from "effect";
import { BRUNO_CTX, createServerTestLayer, FABIA_CTX, MockConfigProvider } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { publicLinkServerMutators } from "#mutations/server/publicLinks";
import { storyPassagesTest } from "#mutations/server/stories/testFixtures";
import {
  STORY_CANARY,
  STORY_WRITER_ORIGIN,
  storyParagraph,
  storyRead,
  storyReadBlock,
  storyText,
} from "#publicLinks/storyLinkFixtures";

const SHARE_TOKEN = /^[A-Za-z0-9_-]{43}$/;

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  KeyValueStore.layerMemory,
  Layer.succeed(Composio, {} as unknown as Composio),
);

interface SeedStoryOptions {
  readonly audienceKind?: "workspace" | "pair";
  readonly docRevision?: number;
}

const seedStory = Effect.fn("test.seedServerStory")(function* ({
  audienceKind = "workspace",
  docRevision = 4,
}: SeedStoryOptions = {}) {
  const db = yield* PrismaService;

  return yield* db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind,
      ...(audienceKind === "pair"
        ? { audiencePairAId: BRUNO_MEMBER_ID, audiencePairBId: FABIA_MEMBER_ID }
        : {}),
      createdByKind: "agent",
      title: "Mobile app",
      state: { create: { docRevision } },
    },
  });
});

const ungatedRead = (storyId: string, words: string): UngatedStoryRead => ({
  storyId,
  read: storyRead(
    [
      { type: "storyTitle", attrs: { emoji: "📱" }, content: [storyText("Mobile app")] },
      storyParagraph("now-1", storyText(words)),
      {
        type: "privateSection",
        attrs: { blockId: "private-1", gate: "circle:private-team" },
        content: [storyParagraph("private-2", storyText(STORY_CANARY))],
      },
    ],
    [storyReadBlock({ blockId: "now-1", region: "now", origin: STORY_WRITER_ORIGIN })],
  ),
});

interface ShareStoryOptions {
  readonly ctx: SessionCtx;
  readonly storyId: string;
  readonly reads: ReadonlyArray<UngatedStoryRead>;
}

const shareStory = ({ ctx, storyId, reads }: ShareStoryOptions) => {
  const args = {
    id: createId(),
    kind: "story" as const,
    sourceId: storyId,
    includeReplies: false,
    token: createId(),
  };

  return runInServerTransaction(publicLinkServerMutators.create.effect({ args, ctx })).pipe(
    Effect.provide(storyPassagesTest([], reads)),
    Effect.as(args),
  );
};

const readLink = Effect.fn("test.readStoryLink")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.publicLink.findUnique({ where: { id }, include: { snapshot: true } });
});

const capturedProperties = Effect.fn("test.storyLinkEvents")(function* (event: string) {
  const posthog = yield* PosthogTest;

  return (yield* posthog.getCapturedEvents)
    .filter((captured) => captured.event === event)
    .map(({ properties }) => properties);
});

describe("[zero.server] publicLinks for stories", () => {
  it.live(
    "freezes the story under a share token without its private sections and captures the share",
    Effect.fn(
      function* () {
        const story = yield* seedStory();
        const args = yield* shareStory({
          ctx: BRUNO_CTX,
          storyId: story.id,
          reads: [ungatedRead(story.id, "The beta ships on Thursday.")],
        });
        const link = yield* readLink(args.id);
        const payload = yield* Schema.decodeUnknown(StoredStoryPayloadSchema)(
          link?.snapshot?.payload,
        );

        expect(link?.token).toMatch(SHARE_TOKEN);
        expect(link?.snapshot?.token).toBe(link?.token);
        expect(link).toMatchObject({ storyId: story.id, sourceCountAtSnapshot: 4 });
        expect(JSON.stringify(link?.snapshot?.payload)).not.toContain(STORY_CANARY);
        expect(payload.masthead.title).toBe("Mobile app");
        expect(payload.blocks.map(({ id }) => id)).toEqual(["now-1"]);
        expect(yield* capturedProperties("public_link_created")).toEqual([
          expect.objectContaining({
            link_kind: "story",
            target_link_id: args.id,
            target_source_id: story.id,
          }),
        ]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "refuses a story between two people and writes nothing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const story = yield* seedStory({ audienceKind: "pair" });
        const exit = yield* shareStory({ ctx: BRUNO_CTX, storyId: story.id, reads: [] }).pipe(
          Effect.exit,
        );

        expect(
          Equal.equals(exit, Exit.fail(new PublicLinkNotShareableError({ reason: "pair_story" }))),
        ).toBe(true);
        expect(yield* db.publicLink.count({ where: { storyId: story.id } })).toBe(0);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.live(
    "rotates to a fresh snapshot of the story as it is now and retires the old page",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        const story = yield* seedStory();
        const args = yield* shareStory({
          ctx: BRUNO_CTX,
          storyId: story.id,
          reads: [ungatedRead(story.id, "First draft.")],
        });
        const before = yield* readLink(args.id);

        yield* db.storyState.update({ where: { storyId: story.id }, data: { docRevision: 7 } });
        yield* runInServerTransaction(
          publicLinkServerMutators.rotate.effect({
            args: { id: args.id, includeReplies: false, token: createId() },
            ctx: FABIA_CTX,
          }),
        ).pipe(Effect.provide(storyPassagesTest([], [ungatedRead(story.id, "Shipped.")])));

        const after = yield* readLink(args.id);
        const revalidated = (yield* jobs.getScheduledJobs)
          .filter(({ jobId }) => jobId === "revalidate-public-links")
          .map(({ payload }) => payload);

        expect(after?.token).not.toBe(before?.token);
        expect(after).toMatchObject({ createdById: FABIA_MEMBER_ID, sourceCountAtSnapshot: 7 });
        expect(JSON.stringify(after?.snapshot?.payload)).toContain("Shipped.");
        expect(JSON.stringify(after?.snapshot?.payload)).not.toContain("First draft.");
        expect(revalidated).toEqual([{ links: [{ kind: "story", token: before?.token }] }]);
      },
      Effect.provide(TestLayer),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
