import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, BRUNO_TEAM_ID, PrismaService } from "@reintersect/database";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import {
  STORY_MERGE_NARROWER_MESSAGE,
  STORY_UNAVAILABLE_MESSAGE,
} from "@reintersect/zero/mutations";
import { Effect, Exit } from "effect";
import { BRUNO_CTX, createServerTestLayer, MockConfigProvider, seedStory } from "#__test__/index";
import { storyMergeServerMutators } from "#mutations/server/stories/merge";
import {
  runStoryMutation,
  storyEvents,
  storyJobs,
  storyLabelsOf,
} from "#mutations/server/stories/testFixtures";
import { seedStoryLink } from "#publicLinks/storyLinkFixtures";

const MERGE_JOB = "merge-stories";

const merge = (storyId: string, intoStoryId: string) =>
  storyMergeServerMutators.merge.effect({ args: { storyId, intoStoryId }, ctx: BRUNO_CTX });

const mergedInto = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story
      .findUniqueOrThrow({ where: { id: storyId }, select: { mergedIntoStoryId: true } })
      .pipe(Effect.map(({ mergedIntoStoryId }) => mergedIntoStoryId)),
  );

describe("[zero.server] stories.merge", () => {
  it.live(
    "refuses to merge into a story fewer people can see and leaves both stories alone",
    Effect.fn(
      function* () {
        const workspace = yield* seedStory();
        const circle = yield* seedStory({ audienceKind: "circle", audienceTeamId: BRUNO_TEAM_ID });

        expect(yield* runStoryMutation(merge(workspace.id, circle.id))).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: STORY_MERGE_NARROWER_MESSAGE })),
        );
        expect(yield* mergedInto(workspace.id)).toBeNull();
        expect(yield* storyLabelsOf(workspace.id)).toStrictEqual({ steers: [], corrections: [] });
        expect(yield* storyJobs(MERGE_JOB)).toStrictEqual([]);
        expect(yield* storyEvents("story_corrected")).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "merges into a wider story, re-points earlier merges without scheduling them and labels the source",
    Effect.fn(
      function* () {
        const source = yield* seedStory({ audienceKind: "circle", audienceTeamId: BRUNO_TEAM_ID });
        const target = yield* seedStory();
        const earlier = yield* seedStory({
          audienceKind: "circle",
          audienceTeamId: BRUNO_TEAM_ID,
          mergedIntoStoryId: source.id,
        });

        expect(yield* runStoryMutation(merge(source.id, target.id))).toStrictEqual(Exit.void);
        expect(yield* mergedInto(source.id)).toBe(target.id);
        expect(yield* mergedInto(earlier.id)).toBe(target.id);
        expect(yield* storyJobs(MERGE_JOB)).toMatchObject([
          {
            payload: {
              storyId: source.id,
              intoStoryId: target.id,
              requestedByMemberId: BRUNO_MEMBER_ID,
            },
          },
        ]);
        expect(yield* storyLabelsOf(source.id)).toMatchObject({
          corrections: [{ kind: "merge", payload: { intoStoryId: target.id } }],
          steers: [{ kind: "merge", relatedStoryId: target.id }],
        });
        expect(yield* storyEvents("story_corrected")).toMatchObject([
          { story_id: source.id, kind: "merge" },
        ]);
        expect(yield* runStoryMutation(merge(source.id, target.id))).toStrictEqual(
          Exit.fail(new NotAllowedException({ message: STORY_UNAVAILABLE_MESSAGE })),
        );
        expect(yield* storyJobs(MERGE_JOB)).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );

  it.live(
    "refreshes the public pages of the merged story and the stories merged into it earlier",
    Effect.fn(
      function* () {
        const source = yield* seedStory();
        const target = yield* seedStory();
        const earlier = yield* seedStory({ mergedIntoStoryId: source.id });
        const sourceLink = yield* seedStoryLink({ storyId: source.id });
        const earlierLink = yield* seedStoryLink({ storyId: earlier.id });

        expect(yield* runStoryMutation(merge(source.id, target.id))).toStrictEqual(Exit.void);

        expect(yield* storyJobs("revalidate-public-links")).toMatchObject([
          {
            payload: {
              links: expect.arrayContaining([
                { kind: "story", token: sourceLink.token },
                { kind: "story", token: earlierLink.token },
              ]),
            },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
    { timeout: 30_000 },
  );
});
