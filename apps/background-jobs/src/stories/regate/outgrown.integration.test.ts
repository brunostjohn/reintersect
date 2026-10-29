import type { StoryGate } from "@reintersect/effect/schema";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { circleStoryGate, conversationSourceKey, pairStoryGate } from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Layer, Ref } from "effect";
import { seedConversation } from "#circleChat/proactive/testFixtures";
import {
  linkParagraph,
  linkProse,
  linkText,
  revalidatedLinks,
  seedStoryPublicLink,
  sharedPayload,
} from "#publicLinks/storyLinkFixtures";
import {
  ACCESS_TEST_TIMEOUT,
  PRIVATE_CIRCLE_ID,
  PUBLIC_CIRCLE_ID,
  SOLO_CIRCLE_ID,
  seedAccessWorld,
} from "#stories/access/testFixtures";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { WRITE_STORY_JOB, WriteStoryPayload } from "#stories/jobs/contract";
import { StorySchedulingTestLayer, scheduledStoryJobs } from "#stories/jobs/testFixtures";
import { REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload } from "./contract.ts";
import { runRegate } from "./run.ts";
import { seedRegateStory, storyAudienceRow } from "./testFixtures.ts";

const OutgrownTestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  StorySchedulingTestLayer,
);

const STORY_ID = "story-regate-outgrown";

interface CapturedEvent {
  readonly event: string;
  readonly properties: unknown;
}

const seedSourcedStory = Effect.fn("test.regate.seedSourcedStory")(function* (
  gates: ReadonlyArray<StoryGate | null>,
  audienceTeamId?: string,
) {
  const posts = yield* Effect.forEach(gates, () => seedConversation(PUBLIC_CIRCLE_ID));

  yield* seedRegateStory({
    storyId: STORY_ID,
    audienceTeamId,
    sources: Array.map(Array.zip(posts, gates), ([postId, gate]) => ({
      kind: "conversation" as const,
      sourceKey: conversationSourceKey(postId),
      entityId: postId,
      gate,
    })),
    citations: [],
  });
});

const runStoryRegate = Effect.gen(function* () {
  const memory = yield* makeStoryCollabClientMemory;
  const captured = yield* Ref.make<ReadonlyArray<CapturedEvent>>([]);

  const analytics = Layer.succeed(AnalyticsService, {
    forAgent: () => ({
      capture: (event: string, properties: unknown) =>
        Ref.update(captured, Array.append({ event, properties })),
    }),
  } as never);

  yield* memory.seed({
    storyId: STORY_ID,
    doc: storyDocJson("Launch", paragraph("p1", text("Hi."))),
  });
  yield* runRegate({
    organizationId: REINTERSECT_ORG_ID,
    scope: { _tag: "story", storyId: STORY_ID },
    requestKey: "regate-outgrown-1",
  }).pipe(Effect.provide(Layer.merge(memory.layer, analytics)));

  return {
    events: yield* Ref.get(captured),
    writes: yield* scheduledStoryJobs(WRITE_STORY_JOB, WriteStoryPayload),
    regates: yield* scheduledStoryJobs(REGATE_STORY_SOURCES_JOB, RegateStorySourcesPayload),
    story: yield* storyAudienceRow(STORY_ID),
  };
});

describe("runRegate audience outgrown", () => {
  it.effect(
    "moves a story whose sources all live in one private circle into that circle",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedSourcedStory([
          circleStoryGate(PRIVATE_CIRCLE_ID),
          circleStoryGate(PRIVATE_CIRCLE_ID),
        ]);

        const { events, writes, regates, story } = yield* runStoryRegate;

        expect(story).toStrictEqual({
          audienceKind: "circle",
          audienceTeamId: PRIVATE_CIRCLE_ID,
          whereStands: "Shipping Friday.",
        });
        expect(events).toStrictEqual([
          {
            event: "story_audience_narrowed",
            properties: {
              story_id: STORY_ID,
              from_audience_kind: "workspace",
              to_audience_kind: "circle",
              $insert_id: `story_audience_narrowed:${STORY_ID}:${circleStoryGate(PRIVATE_CIRCLE_ID)}`,
            },
          },
        ]);
        expect(Array.map(regates, ({ payload }) => payload.scope)).toStrictEqual([
          { _tag: "story", storyId: STORY_ID },
        ]);
        expect(
          Array.map(writes, ({ payload }) => [payload.storyId, payload.urgency]),
        ).toStrictEqual([[STORY_ID, "urgent"]]);
      }).pipe(Effect.provide(OutgrownTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "stops the story's public link when its audience moves, so the link never shows the new circle",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedSourcedStory([
          circleStoryGate(PRIVATE_CIRCLE_ID),
          circleStoryGate(PRIVATE_CIRCLE_ID),
        ]);

        const { token, linkId } = yield* seedStoryPublicLink({
          storyId: STORY_ID,
          payload: sharedPayload([
            linkProse("p1", linkParagraph("p1", linkText("Shared before the move."))),
          ]),
        });
        const { events, story } = yield* runStoryRegate;

        expect(story).toMatchObject({ audienceKind: "circle", audienceTeamId: PRIVATE_CIRCLE_ID });
        expect(yield* db.publicLink.count({ where: { id: linkId } })).toBe(0);
        expect(yield* revalidatedLinks).toStrictEqual([[{ kind: "story", token }]]);
        expect(Array.map(events, ({ event }) => event)).toStrictEqual([
          "public_link_stopped",
          "story_audience_narrowed",
        ]);
        expect(events[0]).toMatchObject({
          properties: { target_link_id: linkId, stopped_by: "audience_moved" },
        });
      }).pipe(Effect.provide(OutgrownTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "keeps a story whose sources span two private circles and asks for an urgent rewrite",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedSourcedStory([
          circleStoryGate(PRIVATE_CIRCLE_ID),
          circleStoryGate(SOLO_CIRCLE_ID),
        ]);

        const { events, writes, story } = yield* runStoryRegate;

        expect(story).toStrictEqual({
          audienceKind: "workspace",
          audienceTeamId: null,
          whereStands: null,
        });
        expect(events).toStrictEqual([]);
        expect(Array.map(writes, ({ payload }) => payload)).toMatchObject([
          {
            storyId: STORY_ID,
            reason: "correction",
            urgency: "urgent",
            refreshCause: "audienceOutgrown",
          },
        ]);
      }).pipe(Effect.provide(OutgrownTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "still asks for the urgent rewrite when this regate cleared a line citing a narrowed source",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;

        const cited = yield* seedConversation(PRIVATE_CIRCLE_ID);
        const other = yield* seedConversation(SOLO_CIRCLE_ID);

        yield* seedRegateStory({
          storyId: STORY_ID,
          whereStandsSources: [{ kind: "conversation", id: cited }],
          sources: Array.map([cited, other], (postId) => ({
            kind: "conversation" as const,
            sourceKey: conversationSourceKey(postId),
            entityId: postId,
            gate: null,
          })),
          citations: [],
        });

        const { events, writes, story } = yield* runStoryRegate;

        expect(story).toStrictEqual({
          audienceKind: "workspace",
          audienceTeamId: null,
          whereStands: null,
        });
        expect(events).toStrictEqual([]);
        expect(Array.map(writes, ({ payload }) => payload)).toMatchObject([
          {
            storyId: STORY_ID,
            reason: "correction",
            urgency: "urgent",
            refreshCause: "audienceOutgrown",
          },
        ]);
      }).pipe(Effect.provide(OutgrownTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "never moves a story into a place with readers its audience doesn't have",
    () =>
      Effect.gen(function* () {
        yield* seedAccessWorld;
        yield* seedSourcedStory([pairStoryGate(FABIA_MEMBER_ID, AUSTIN_MEMBER_ID)], SOLO_CIRCLE_ID);

        const { events, writes, story } = yield* runStoryRegate;

        expect(story).toStrictEqual({
          audienceKind: "circle",
          audienceTeamId: SOLO_CIRCLE_ID,
          whereStands: null,
        });
        expect(events).toStrictEqual([]);
        expect(Array.map(writes, ({ payload }) => payload.refreshCause)).toStrictEqual([
          "audienceOutgrown",
        ]);
      }).pipe(Effect.provide(OutgrownTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );

  it.effect(
    "leaves a story that still has a source its audience covers",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedAccessWorld;
        yield* seedSourcedStory([null, circleStoryGate(PRIVATE_CIRCLE_ID)]);

        const { events, writes, story } = yield* runStoryRegate;
        const sources = yield* db.storySource.count({ where: { storyId: STORY_ID } });

        expect(sources).toBe(2);
        expect(story).toStrictEqual({
          audienceKind: "workspace",
          audienceTeamId: null,
          whereStands: "Shipping Friday.",
        });
        expect(events).toStrictEqual([]);
        expect(writes).toStrictEqual([]);
      }).pipe(Effect.provide(OutgrownTestLayer)),
    ACCESS_TEST_TIMEOUT,
  );
});
