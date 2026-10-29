import type { Prisma } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import { conversationSourceKey } from "@reintersect/effect/schema";
import { createAllDbsLayer, seedPost } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { Audience } from "#ai/tools/audience";
import { seedOverlapCircle } from "#circleChat/overlap/testFixtures";
import { unpromptedStoryLines } from "./unpromptedStories";
import { UnpromptedAnchor } from "./unpromptedTypes";

const TEST_TIMEOUT = { timeout: 60_000 };

const AT = new Date("2026-10-20T09:00:00.000Z");

const minutesAfter = (minutes: number) => new Date(AT.getTime() + minutes * 60_000);

interface StorySeed {
  readonly id: string;
  readonly minute: number;
  readonly postIds: ReadonlyArray<string>;
  readonly data?: Partial<Prisma.StoryUncheckedCreateInput>;
}

const seedStory = Effect.fn("test.unprompted.story")(function* ({
  id,
  minute,
  postIds,
  data = {},
}: StorySeed) {
  const db = yield* PrismaService;

  yield* db.story.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
      title: `Story ${id}`,
      phase: "doing",
      lastActivityAt: minutesAfter(minute),
      ...data,
    },
  });
  yield* db.storySource.createMany({
    data: Array.map(postIds, (postId) => ({
      storyId: id,
      organizationId: REINTERSECT_ORG_ID,
      kind: "conversation" as const,
      sourceKey: conversationSourceKey(postId),
      postId,
      assignedBy: "person" as const,
      assignedRule: "person" as const,
      occurredAt: AT,
      lastActivityAt: AT,
    })),
  });
});

const seedOverlap = Effect.gen(function* () {
  const homeTeamId = yield* seedOverlapCircle({ memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID] });
  const otherTeamId = yield* seedOverlapCircle({ memberIds: [FABIA_MEMBER_ID] });
  const homePostId = yield* seedPost({ teamId: homeTeamId });
  const otherPostId = yield* seedPost({ teamId: otherTeamId });

  yield* seedStory({ id: "shared", minute: 1, postIds: [homePostId, otherPostId] });
  yield* Effect.forEach(["home-a", "home-b", "home-c"], (id, index) =>
    seedStory({ id, minute: index + 2, postIds: [homePostId] }),
  );
  yield* seedStory({
    id: "shared-circle",
    minute: 9,
    postIds: [homePostId, otherPostId],
    data: { audienceKind: "circle", audienceTeamId: homeTeamId },
  });

  return {
    homeTeamId,
    homePostId,
    otherTeamId,
    otherPostId,
    audience: Audience.Circle({
      circleId: homeTeamId,
      allowedCircleIds: [homeTeamId, otherTeamId],
      sourcePostId: homePostId,
      sourceReplyId: Option.none(),
    }),
  };
});

const reader = circleAgentReader({ orgId: REINTERSECT_ORG_ID });

describe("unpromptedStoryLines", () => {
  it.effect(
    "puts the workspace story both overlapping conversations share first",
    () =>
      Effect.gen(function* () {
        const world = yield* seedOverlap;

        const overlap = yield* unpromptedStoryLines({
          reader,
          audience: world.audience,
          anchor: UnpromptedAnchor.Overlap({
            homeTeamId: world.homeTeamId,
            homePostId: world.homePostId,
            otherTeamId: world.otherTeamId,
            otherPostId: world.otherPostId,
          }),
        });
        const thread = yield* unpromptedStoryLines({
          reader,
          audience: world.audience,
          anchor: UnpromptedAnchor.Thread({
            postId: world.homePostId,
            anchorMessageId: Option.none(),
          }),
        });
        const loose = yield* unpromptedStoryLines({
          reader,
          audience: world.audience,
          anchor: UnpromptedAnchor.NewMessage({ teamId: world.homeTeamId }),
        });

        expect(Array.map(overlap, ({ storyId }) => storyId)).toStrictEqual([
          "shared",
          "shared-circle",
          "home-c",
        ]);
        expect(Array.map(thread, ({ storyId }) => storyId)).toStrictEqual([
          "shared-circle",
          "home-c",
          "home-b",
        ]);
        expect(loose).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TEST_TIMEOUT,
  );
});
