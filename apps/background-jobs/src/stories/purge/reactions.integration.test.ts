import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { AnchoredRow, AppliedStoryOp } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { paragraph, text } from "@reintersect/story-doc/testing";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option, Order } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { scrubPurgedPassageAnchors } from "./reactions.ts";

const STORY_ID = "story-purge-anchors";

interface PassageOptions {
  readonly blockId: string;
  readonly exact: string;
  readonly prefix?: string;
  readonly suffix?: string;
}

const passage = ({ blockId, exact, prefix = "", suffix = "" }: PassageOptions) => ({
  blockId,
  exact,
  prefix,
  suffix,
  start: prefix.length,
});

const applied = (
  before: ReadonlyArray<StoryNodeJson>,
  after: ReadonlyArray<StoryNodeJson>,
): AppliedStoryOp => ({
  _tag: "applied",
  opIndex: 0,
  blockIds: ["p1", "p2"],
  before,
  after,
  inverse: [],
});

const seedStory = Effect.flatMap(PrismaService, (db) =>
  db.story.create({
    data: {
      id: STORY_ID,
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "workspace",
      createdByKind: "agent",
      title: "Launch",
    },
  }),
);

interface SeedReactionOptions {
  readonly emoji: string;
  readonly anchor: ReturnType<typeof passage>;
}

const seedReaction = Effect.fn("test.purge.seedReaction")(function* ({
  emoji,
  anchor,
}: SeedReactionOptions) {
  const db = yield* PrismaService;

  return yield* db.storyReaction.create({
    data: {
      storyId: STORY_ID,
      memberId: BRUNO_MEMBER_ID,
      emoji,
      anchor,
      anchorKey: `${anchor.blockId}:${anchor.start}:${anchor.exact}`,
    },
    select: { id: true },
  });
});

const seedRun = (anchor: ReturnType<typeof passage>) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storyAgentRun.create({
      data: {
        storyId: STORY_ID,
        memberId: BRUNO_MEMBER_ID,
        kind: "steer",
        state: "applied",
        anchor,
        instruction: "Tighten this.",
      },
      select: { id: true },
    }),
  );

describe("scrubPurgedPassageAnchors", () => {
  it.effect(
    "drops reactions whose passage the purge removed and forgets context it cut",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedStory;

        const removedSentence = passage({ blockId: "p1", exact: "Dana leaves in March." });
        const keptWithLostContext = passage({
          blockId: "p1",
          exact: "Ship Friday.",
          suffix: " Dana leaves",
        });
        const keptWhole = passage({ blockId: "p1", exact: "Ship Friday." });
        const deletedBlock = passage({ blockId: "p2", exact: "Budget is final." });
        const untouchedBlock = passage({ blockId: "p3", exact: "Hiring is on track." });

        const gone = yield* seedReaction({ emoji: "👀", anchor: removedSentence });
        const narrowed = yield* seedReaction({ emoji: "👍", anchor: keptWithLostContext });
        const kept = yield* seedReaction({ emoji: "🎉", anchor: keptWhole });
        const inDeletedBlock = yield* seedReaction({ emoji: "🔥", anchor: deletedBlock });
        const elsewhere = yield* seedReaction({ emoji: "✅", anchor: untouchedBlock });
        const goneRun = yield* seedRun(removedSentence);
        const narrowedRun = yield* seedRun(keptWithLostContext);

        const scrubbed = yield* scrubPurgedPassageAnchors({
          storyId: STORY_ID,
          result: applied(
            [
              paragraph("p1", text("Ship Friday. Dana leaves in March.")),
              paragraph("p2", text("Budget is final.")),
            ],
            [paragraph("p1", text("Ship Friday."))],
          ),
        });
        const reactions = yield* db.storyReaction.findMany({
          where: { storyId: STORY_ID },
          select: { id: true, anchor: true },
        });
        const runs = yield* db.storyAgentRun.findMany({
          where: { storyId: STORY_ID },
          select: { id: true, anchor: true },
        });
        const idsOf = (rows: ReadonlyArray<{ readonly id: string }>) =>
          Array.sort(
            Array.map(rows, ({ id }) => id),
            Order.string,
          );
        const anchorOf = (rows: ReadonlyArray<AnchoredRow>, id: string) =>
          Option.getOrNull(
            Option.map(
              Array.findFirst(rows, (row) => row.id === id),
              ({ anchor }) => anchor,
            ),
          );

        expect(scrubbed).toStrictEqual({
          reactionsDropped: 2,
          reactionsNarrowed: 1,
          runsCleared: 1,
          runsNarrowed: 1,
        });
        expect(idsOf(reactions)).toStrictEqual(idsOf([narrowed, kept, elsewhere]));
        expect(Array.intersection(idsOf(reactions), idsOf([gone, inDeletedBlock]))).toStrictEqual(
          [],
        );
        expect(anchorOf(reactions, narrowed.id)).toStrictEqual({
          ...keptWithLostContext,
          suffix: "",
        });
        expect(anchorOf(reactions, kept.id)).toStrictEqual(keptWhole);
        expect(anchorOf(reactions, elsewhere.id)).toStrictEqual(untouchedBlock);
        expect(anchorOf(runs, goneRun.id)).toStrictEqual({ ...removedSentence, exact: "" });
        expect(anchorOf(runs, narrowedRun.id)).toStrictEqual({
          ...keptWithLostContext,
          suffix: "",
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    ACCESS_TEST_TIMEOUT,
  );
});
