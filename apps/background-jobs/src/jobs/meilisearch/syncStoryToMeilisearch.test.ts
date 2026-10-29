import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { StoryCollabReadOptions } from "#stories/collab/types";
import type { StorySearchRow } from "./storyDocumentPlan";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { memberStoryGate } from "@reintersect/effect/schema";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Effect, Exit, Layer, Option, Ref } from "effect";
import { StoryCollabClient } from "#stories/collab/client";
import {
  StoryCollabNotConfiguredError,
  StoryCollabNotFoundError,
  StoryCollabUnavailableError,
} from "#stories/collab/errors";
import { storyDocumentId } from "./storyDocumentPlan";
import { syncStoryToMeilisearch } from "./syncStoryToMeilisearch";

const STORY_ID = "cmstory0000000000000000001";

const SOLO = memberStoryGate("member-a");

const LAST_ACTIVITY_AT = new Date("2026-10-27T09:00:00.000Z");

const storyRow = (overrides: Partial<StorySearchRow> = {}): StorySearchRow => ({
  id: STORY_ID,
  organizationId: "org-1",
  audienceKind: "workspace",
  audienceTeamId: null,
  audiencePairAId: null,
  audiencePairBId: null,
  audienceAgentConversationId: null,
  audienceMemberId: null,
  emoji: "📱",
  title: "Mobile app",
  phase: "doing",
  whereStands: "The beta is out with testers.",
  lastActivityAt: LAST_ACTIVITY_AT,
  doc: { gates: [] },
  ...overrides,
});

const storyDoc = (paragraphs: ReadonlyArray<string>): StoryNodeJson => ({
  type: "doc",
  content: [
    {
      type: STORY_NODE.title,
      attrs: { emoji: "📱" },
      content: [{ type: "text", text: "Mobile app" }],
    },
    ...Array.map(paragraphs, (text) => ({ type: "paragraph", content: [{ type: "text", text }] })),
  ],
});

const prismaLayer = (row: StorySearchRow | null, activeMemberIds: ReadonlyArray<string> = []) =>
  Layer.succeed(PrismaService, {
    story: { findFirst: () => Effect.succeed(row) },
    member: { findMany: () => Effect.succeed(Array.map(activeMemberIds, (id) => ({ id }))) },
  } as never);

const readingCollab = Effect.gen(function* () {
  const reads = yield* Ref.make(Array.empty<StoryCollabReadOptions>());

  const read = (options: StoryCollabReadOptions) =>
    Ref.update(reads, Array.append(options)).pipe(
      Effect.as({
        doc: storyDoc(
          Array.match(options.request.gates ?? [], {
            onEmpty: () => ["We shipped the beta."],
            onNonEmpty: () => ["We shipped the beta.", "Ana's budget is tight."],
          }),
        ),
        blocks: [],
        coreSeq: 4,
      }),
    );

  return {
    reads: Ref.get(reads),
    layer: Layer.succeed(
      StoryCollabClient,
      StoryCollabClient.make({ read, write: () => Effect.die("unused") }),
    ),
  };
});

const failingCollab = (
  failure: StoryCollabNotConfiguredError | StoryCollabNotFoundError | StoryCollabUnavailableError,
) =>
  Layer.succeed(
    StoryCollabClient,
    StoryCollabClient.make({ read: () => Effect.fail(failure), write: () => Effect.die("unused") }),
  );

const UNGATED_DOCUMENT = {
  id: `${STORY_ID}_open`,
  orgId: "org-1",
  storyId: STORY_ID,
  gate: null,
  workspace: true,
  readerMemberIds: [],
  emoji: "📱",
  title: "Mobile app",
  phase: "doing",
  whereStands: "The beta is out with testers.",
  text: "Mobile app\n\nWe shipped the beta.",
  lastActivityAt: LAST_ACTIVITY_AT.getTime(),
};

describe("syncStoryToMeilisearch", () => {
  it.effect("deletes every document of a story that is no longer live", () =>
    Effect.gen(function* () {
      const meili = yield* MeilisearchTest;

      yield* syncStoryToMeilisearch({ storyId: STORY_ID });

      const stories = yield* meili.getStories;

      expect(stories.added).toStrictEqual([]);
      expect(stories.deletedByFilter).toStrictEqual([{ filter: `storyId = "${STORY_ID}"` }]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          MeilisearchTestLayer,
          prismaLayer(null),
          failingCollab(
            new StoryCollabUnavailableError({ storyId: STORY_ID, reason: "transport" }),
          ),
        ),
      ),
    ),
  );

  it.effect(
    "indexes a workspace story's ungated view and drops the documents it no longer builds",
    () =>
      Effect.gen(function* () {
        const collab = yield* readingCollab;
        const meili = yield* MeilisearchTest;

        yield* syncStoryToMeilisearch({ storyId: STORY_ID }).pipe(Effect.provide(collab.layer));

        const stories = yield* meili.getStories;

        expect(stories.added).toStrictEqual([UNGATED_DOCUMENT]);
        expect(stories.deletedByFilter).toStrictEqual([
          { filter: `storyId = "${STORY_ID}" AND id NOT IN ["${STORY_ID}_open"]` },
        ]);
        expect(Array.map(yield* collab.reads, ({ request }) => request.gates)).toStrictEqual([[]]);
      }).pipe(Effect.provide(Layer.mergeAll(MeilisearchTestLayer, prismaLayer(storyRow())))),
  );

  it.effect("indexes a gate's view from the owner's gate read for that gate's readers only", () =>
    Effect.gen(function* () {
      const collab = yield* readingCollab;
      const meili = yield* MeilisearchTest;

      yield* syncStoryToMeilisearch({ storyId: STORY_ID }).pipe(Effect.provide(collab.layer));

      const stories = yield* meili.getStories;
      const gateId = storyDocumentId(STORY_ID, Option.some(SOLO));

      expect(stories.added).toStrictEqual([
        UNGATED_DOCUMENT,
        {
          ...UNGATED_DOCUMENT,
          id: gateId,
          gate: SOLO,
          workspace: false,
          readerMemberIds: ["member-a"],
          text: "Mobile app\n\nWe shipped the beta.\n\nAna's budget is tight.",
        },
      ]);
      expect(stories.deletedByFilter).toStrictEqual([
        { filter: `storyId = "${STORY_ID}" AND id NOT IN ["${STORY_ID}_open", "${gateId}"]` },
      ]);
      expect(Array.map(yield* collab.reads, ({ request }) => request.gates)).toStrictEqual([
        [],
        [SOLO],
      ]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          MeilisearchTestLayer,
          prismaLayer(storyRow({ doc: { gates: [{ gate: SOLO }] } }), ["member-a"]),
        ),
      ),
    ),
  );

  it.effect("deletes a live story's documents when nobody can read any of its views", () =>
    Effect.gen(function* () {
      const meili = yield* MeilisearchTest;

      yield* syncStoryToMeilisearch({ storyId: STORY_ID });

      const stories = yield* meili.getStories;

      expect(stories.added).toStrictEqual([]);
      expect(stories.deletedByFilter).toStrictEqual([{ filter: `storyId = "${STORY_ID}"` }]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          MeilisearchTestLayer,
          prismaLayer(storyRow({ audienceKind: "member", audienceMemberId: "member-gone" })),
          failingCollab(
            new StoryCollabUnavailableError({ storyId: STORY_ID, reason: "transport" }),
          ),
        ),
      ),
    ),
  );

  it.effect.each([
    { case: "isn't configured", failure: new StoryCollabNotConfiguredError({ storyId: STORY_ID }) },
    { case: "has no document yet", failure: new StoryCollabNotFoundError({ storyId: STORY_ID }) },
  ])("keeps the story's documents when its collaboration $case", ({ failure }) =>
    Effect.gen(function* () {
      const meili = yield* MeilisearchTest;

      yield* syncStoryToMeilisearch({ storyId: STORY_ID });

      const stories = yield* meili.getStories;

      expect(stories.added).toStrictEqual([]);
      expect(stories.deleted).toStrictEqual([]);
      expect(stories.deletedByFilter).toStrictEqual([]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(MeilisearchTestLayer, prismaLayer(storyRow()), failingCollab(failure)),
      ),
    ),
  );

  it.effect("fails so the queue retries when the story's owner is unavailable", () =>
    Effect.gen(function* () {
      const meili = yield* MeilisearchTest;
      const unavailable = new StoryCollabUnavailableError({
        storyId: STORY_ID,
        reason: "ownerUnavailable",
      });

      const exit = yield* Effect.exit(
        syncStoryToMeilisearch({ storyId: STORY_ID }).pipe(
          Effect.provide(failingCollab(unavailable)),
        ),
      );
      const stories = yield* meili.getStories;

      expect(exit).toEqual(Exit.fail(unavailable));
      expect(stories.added).toStrictEqual([]);
      expect(stories.deletedByFilter).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.mergeAll(MeilisearchTestLayer, prismaLayer(storyRow())))),
  );
});
