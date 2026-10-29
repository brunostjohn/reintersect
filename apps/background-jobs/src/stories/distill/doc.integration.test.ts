import type { StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import type { Node } from "@tiptap/pm/model";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import {
  STORY_HISTORY_AT_ATTR,
  STORY_HISTORY_UNTIL_ATTR,
  STORY_NODE,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashSet, Layer, Option } from "effect";
import { ACCESS_TEST_TIMEOUT } from "#stories/access/testFixtures";
import { StoryCollabClient } from "#stories/collab/client";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { StorySchedulingTestLayer } from "#stories/jobs/testFixtures";
import { applyWriterPass } from "#stories/write/apply";
import { block, passContext, passResult, sentence, titleBlock } from "#stories/write/testFixtures";
import { NotificationsTestLayer } from "#testFixtures/notifications";
import { STORY_DISTILL_FOLD_SUMMARY } from "./doc.ts";
import { eraFoldOps, historyEras } from "./eras.ts";

const marker = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

const FIRST = "Sep 1, 2026: The team picked Expo.";

const SECOND = "Sep 15, 2026: The team shipped the beta.";

const SEED = storyDocJson(
  "Launch",
  marker("rn", "now"),
  paragraph("n1", text("Old now.")),
  marker("rh", "history"),
  paragraph("h1", text(FIRST)),
  paragraph("h2", text(SECOND)),
);

const historyBlock = (blockId: string, value: string) =>
  block(blockId, { region: "history", sentences: [{ text: value, cites: ["a1"] }] });

const texts = (core: Option.Option<Node>) =>
  Option.match(core, {
    onNone: () => [],
    onSome: (doc) => Array.map(doc.children, (child) => child.textContent),
  });

describe("distill folds through the writer's apply path", () => {
  it.effect(
    "folds an era under the period it covers and leaves the writer's cursor where it was",
    () =>
      Effect.flatMap(makeStoryCollabClientMemory, (memory) =>
        Effect.gen(function* () {
          const db = yield* PrismaService;
          const collab = yield* StoryCollabClient;

          const story = yield* db.story.create({
            data: {
              organizationId: REINTERSECT_ORG_ID,
              audienceKind: "workspace",
              title: "Launch",
              createdByKind: "agent",
            },
            select: { id: true },
          });

          yield* memory.seed({ storyId: story.id, doc: SEED });

          const read = yield* collab.read({ storyId: story.id, request: { gates: [] } });
          const ctx = passContext({
            storyId: story.id,
            read,
            blocks: [titleBlock, historyBlock("h1", FIRST), historyBlock("h2", SECOND)],
          });
          const eras = historyEras({ ctx, dead: HashSet.empty() });
          const ops = eraFoldOps(eras, {
            eras: [
              {
                era: "era1",
                sentences: [sentence("The team picked Expo and shipped the beta.", "a1")],
              },
            ],
          });

          const applied = yield* applyWriterPass({
            reason: "distill",
            result: passResult(ctx, ops, STORY_DISTILL_FOLD_SUMMARY),
          });
          const revision = yield* db.storyRevision.findFirstOrThrow({
            where: { storyId: story.id },
            include: { ops: true },
          });

          expect(applied.dropped).toStrictEqual([]);
          const core = yield* memory.core(story.id);

          expect(texts(core)).toStrictEqual([
            "Launch",
            "",
            "Old now.",
            "",
            "The team picked Expo and shipped the beta.",
          ]);
          expect(
            Option.map(core, (doc) => ({
              at: doc.lastChild?.attrs[STORY_HISTORY_AT_ATTR],
              until: doc.lastChild?.attrs[STORY_HISTORY_UNTIL_ATTR],
            })),
          ).toStrictEqual(Option.some({ at: "2026-09-01", until: "2026-09-30" }));
          expect(revision).toMatchObject({
            reason: "distill",
            summary: STORY_DISTILL_FOLD_SUMMARY,
            throughAt: null,
          });
          expect(Array.dedupe(Array.map(revision.ops, ({ opKind }) => opKind))).toStrictEqual([
            "FoldHistory",
          ]);
        }).pipe(
          Effect.provide(
            Layer.mergeAll(
              memory.layer,
              createAllDbsLayer({ seed: true }),
              NotificationsTestLayer,
              StorySchedulingTestLayer,
            ),
          ),
        ),
      ),
    ACCESS_TEST_TIMEOUT,
  );
});
