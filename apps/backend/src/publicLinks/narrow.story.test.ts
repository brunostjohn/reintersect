import { describe, expect, it } from "@effect/vitest";
import { refreshStoryPublicLinks } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { Array, Effect } from "effect";
import { readPublicLink } from "./read";
import {
  EMPTY_STORY_PAYLOAD,
  STORY_CANARY,
  seedShareStory,
  seedStoryLink,
  storyParagraph,
  storyRead,
  storyText,
} from "./storyLinkFixtures";
import { createPublicLinksTestLayer } from "./testFixtures";

const HIDDEN_BLOCK = { type: "hiddenBlock", attrs: { id: "b".repeat(22) } };

const HIDDEN_INLINE = { type: "hiddenInline", attrs: { id: "a".repeat(22) } };

const prose = (id: string, node: unknown) =>
  ({
    _tag: "prose",
    id,
    region: "body",
    machine: false,
    content: { type: "doc", content: [node] },
  }) as const;

const seedSharedParagraphs = Effect.fn("test.seedSharedParagraphs")(function* (
  ...paragraphs: ReadonlyArray<readonly [string, string]>
) {
  const story = yield* seedShareStory();
  const link = yield* seedStoryLink({
    storyId: story.id,
    payload: {
      ...EMPTY_STORY_PAYLOAD,
      blocks: Array.map(paragraphs, ([id, words]) =>
        prose(id, storyParagraph(id, storyText(words))),
      ),
    },
  });

  return { storyId: story.id, ...link };
});

const narrowTo = (storyId: string, ...content: ReadonlyArray<unknown>) =>
  refreshStoryPublicLinks({
    organizationId: REINTERSECT_ORG_ID,
    storyId,
    readUngated: Effect.succeed(storyRead(content)),
  });

const storedJson = Effect.fn("test.storedJson")(function* (linkId: string) {
  const db = yield* PrismaService;

  const snapshot = yield* db.publicLinkSnapshot.findUniqueOrThrow({
    where: { publicLinkId: linkId },
  });

  return JSON.stringify(snapshot.payload);
});

describe("a shared story narrowed after it was shared", () => {
  it.scoped(
    "loses a person's paragraph made private from the public read and the stored payload",
    Effect.fn(function* () {
      const { storyId, token, linkId } = yield* seedSharedParagraphs(
        ["person", `${STORY_CANARY} budget is 40k.`],
        ["kept", "We ship Friday."],
      );
      const before = yield* readPublicLink(token);

      yield* narrowTo(storyId, HIDDEN_BLOCK, storyParagraph("kept", storyText("We ship Friday.")));

      const after = yield* readPublicLink(token);

      expect(JSON.stringify(before)).toContain(STORY_CANARY);
      expect(
        after.kind === "story" ? Array.map(after.payload.blocks, ({ id }) => id) : [],
      ).toStrictEqual(["kept"]);
      expect(JSON.stringify(after)).not.toContain(STORY_CANARY);
      expect(yield* storedJson(linkId)).not.toContain(STORY_CANARY);
    }, Effect.provide(createPublicLinksTestLayer())),
  );

  it.scoped(
    "cuts a range made private out of a person's paragraph and keeps the rest of it",
    Effect.fn(function* () {
      const { storyId, token, linkId } = yield* seedSharedParagraphs([
        "person",
        `Budget is ${STORY_CANARY}. Ship it.`,
      ]);

      yield* narrowTo(
        storyId,
        storyParagraph("person", storyText("Budget is "), HIDDEN_INLINE, storyText(". Ship it.")),
      );

      const after = yield* readPublicLink(token);

      expect(after).toMatchObject({
        payload: {
          blocks: [
            {
              id: "person",
              content: { content: [{ content: [{ text: "Budget is " }, { text: ". Ship it." }] }] },
            },
          ],
        },
      });
      expect(yield* storedJson(linkId)).not.toContain(STORY_CANARY);
    }, Effect.provide(createPublicLinksTestLayer())),
  );
});
