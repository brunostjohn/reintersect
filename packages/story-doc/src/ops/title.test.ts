import { describe, expect, it } from "@effect/vitest";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { paragraph, storyDoc, storyTestSchema, text } from "#testing/index";
import { blockHash, storyTitleHash } from "./hash.ts";
import { appliedOf, run } from "./testFixtures.ts";

const DOC = storyDoc("Launch", paragraph("p1", text("Now.")));

const TITLE_HASH = blockHash(DOC.child(0));

describe("setTitle with an expected hash", () => {
  it("renames the story when the title is still the one the writer read", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [{ _tag: "setTitle", emoji: "🚀", title: "Launch v2", expectedHash: TITLE_HASH }],
    });

    expect(doc.child(0).textContent).toBe("Launch v2");
    expect(appliedOf(results[0]).inverse).toMatchObject([
      { _tag: "restoreTitle", title: "Launch" },
    ]);
  });

  it("refuses to rename the story when someone changed the title since the read", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [
        { _tag: "setTitle", emoji: null, title: "A person's title", expectedHash: TITLE_HASH },
        { _tag: "setTitle", emoji: null, title: "Writer title", expectedHash: TITLE_HASH },
      ],
    });

    expect(results[1]).toStrictEqual({ _tag: "rejected", opIndex: 1, reason: "blockChanged" });
    expect(doc.child(0).textContent).toBe("A person's title");
  });

  it("keeps renaming without a check when no hash is sent", () => {
    const { doc, results } = run({
      doc: DOC,
      ops: [
        { _tag: "setTitle", emoji: null, title: "First" },
        { _tag: "setTitle", emoji: null, title: "Second" },
      ],
    });

    expect(results[1]?._tag).toBe("applied");
    expect(doc.child(0).textContent).toBe("Second");
  });
});

describe("storyTitleHash", () => {
  it("hashes a title's JSON the same way blockHash hashes its node", () => {
    const empty = storyDoc("", paragraph("p1", text("Now.")));
    const emoji = storyTestSchema().nodeFromJSON({
      type: STORY_NODE.title,
      attrs: { emoji: "🚀" },
      content: [text("Launch")],
    });

    expect(storyTitleHash(DOC.child(0).toJSON())).toBe(TITLE_HASH);
    expect(storyTitleHash(empty.child(0).toJSON())).toBe(blockHash(empty.child(0)));
    expect(storyTitleHash(emoji.toJSON())).toBe(blockHash(emoji));
    expect(storyTitleHash(emoji.toJSON())).not.toBe(TITLE_HASH);
  });
});
