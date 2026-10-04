// @vitest-environment jsdom
import { type AnyExtension, generateText, getSchema } from "@tiptap/core";
import { generateHTML } from "@tiptap/html";
import { StarterKit } from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { Emoji } from "./emojiExtension";
import { getBaseExtensions } from "./extensions";
import { ReadOnlyEmoji } from "./readOnlyEmoji";

const emojiDoc = (name: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "emoji", attrs: { name } }] }],
});

const emojiSpec = (extension: AnyExtension) =>
  JSON.parse(JSON.stringify(getSchema([StarterKit, extension]).spec.nodes.get("emoji")));

describe("ReadOnlyEmoji", () => {
  it("defines the same schema node as the editor emoji", () => {
    expect(emojiSpec(ReadOnlyEmoji)).toEqual(emojiSpec(Emoji.configure()));
  });

  it("renders the catalog character without probing support", () => {
    expect(generateHTML(emojiDoc("tada"), [StarterKit, ReadOnlyEmoji])).toBe(
      '<p><span data-name="tada" data-type="emoji">🎉</span></p>',
    );
  });

  it("renders an unknown name as its shortcode", () => {
    expect(generateHTML(emojiDoc("partyparrot"), [StarterKit, ReadOnlyEmoji])).toContain(
      ":partyparrot:",
    );
  });

  it("renders through the base extensions", () => {
    expect(generateHTML(emojiDoc("smile"), getBaseExtensions({ type: "posts" }))).toContain(
      '<span data-name="smile" data-type="emoji">😄</span>',
    );
  });

  it("renders the character as plain text", () => {
    expect(generateText(emojiDoc("+1"), [StarterKit, ReadOnlyEmoji])).toBe("👍");
  });
});
