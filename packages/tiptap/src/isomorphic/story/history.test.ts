import { describe, expect, it } from "@effect/vitest";
import {
  getAttributesFromExtensions,
  getSchema,
  getSplittedAttributes,
  resolveExtensions,
} from "@tiptap/core";
import { Option, Schema } from "effect";
import { paragraphNode, textNode } from "#isomorphic/contentBuilders.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { getServerStoryExtensions } from "#server/storyExtensions.ts";
import {
  STORY_HISTORY_AT_ATTR,
  STORY_HISTORY_UNTIL_ATTR,
  StoryHistoryDatesAttrsSchema,
} from "./attrs.ts";

const extensions = getBaseExtensions({ type: "story" });
const schema = getSchema(extensions);

const dated = {
  ...paragraphNode([textNode("The team shipped the beta.")]),
  attrs: { blockId: "h1", [STORY_HISTORY_AT_ATTR]: "2026-10-03", [STORY_HISTORY_UNTIL_ATTR]: null },
};

describe("story history dates", () => {
  it("gives every paragraph empty history dates by default", () => {
    expect(schema.nodes.paragraph.create().attrs).toMatchObject({
      [STORY_HISTORY_AT_ATTR]: null,
      [STORY_HISTORY_UNTIL_ATTR]: null,
    });
  });

  it("keeps the dates through a JSON round trip, so the collab schema never drops them", () => {
    expect(schema.nodeFromJSON(dated).toJSON().attrs).toMatchObject({
      [STORY_HISTORY_AT_ATTR]: "2026-10-03",
      [STORY_HISTORY_UNTIL_ATTR]: null,
    });
  });

  it("keeps the dates in the server story schema too", () => {
    const server = getSchema(getServerStoryExtensions());

    expect(server.nodeFromJSON(dated).attrs[STORY_HISTORY_AT_ATTR]).toBe("2026-10-03");
  });

  it("drops the dates when a person splits the entry", () => {
    const attributes = getAttributesFromExtensions(resolveExtensions(extensions));

    expect(
      getSplittedAttributes(attributes, "paragraph", {
        blockId: "h1",
        [STORY_HISTORY_AT_ATTR]: "2026-10-03",
        [STORY_HISTORY_UNTIL_ATTR]: "2026-10-31",
      }),
    ).toEqual({});
  });

  it("decodes only ISO calendar dates", () => {
    const decode = Schema.decodeUnknownOption(StoryHistoryDatesAttrsSchema);

    expect(Option.isSome(decode({ at: "2026-09-01", until: "2026-09-30" }))).toBe(true);
    expect(Option.isSome(decode({ at: "Sep 1, 2026", until: null }))).toBe(false);
  });
});
