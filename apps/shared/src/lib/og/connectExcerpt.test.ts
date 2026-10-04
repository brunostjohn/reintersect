import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { connectExcerpt } from "./connectExcerpt";

const paragraph = (...content: ReadonlyArray<unknown>) => ({ type: "paragraph", content });

const text = (value: string) => ({ type: "text", text: value });

const doc = (...content: ReadonlyArray<unknown>) => ({ type: "doc", content });

describe("connectExcerpt", () => {
  it("reads the author's words as one line, with mentions and emoji", () => {
    const document = doc(
      paragraph(
        text("Thanks "),
        { type: "mention", attrs: { itemType: "person", id: "actor_aaron", text: "Aaron" } },
        text(" for the fix "),
        { type: "emoji", attrs: { name: "rocket" } },
      ),
      paragraph(text("Next:"), { type: "hardBreak" }, text("the pricing copy.")),
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [paragraph(text("Billing"))] }],
      },
    );

    expect(connectExcerpt(document)).toEqual(
      Option.some("Thanks @Aaron for the fix 🚀 Next: the pricing copy. Billing"),
    );
  });

  it("names shared conversations and circles by their label, never quoting other people", () => {
    const document = doc(
      paragraph(text("See "), {
        type: "mention",
        attrs: { itemType: "post", id: "post_1", text: "Rollout plan" },
      }),
      { type: "blockquote", content: [paragraph(text("Someone else's words"))] },
      {
        type: "quote",
        attrs: { source: { kind: "post", id: "post_2" } },
        content: [paragraph(text("Quoted"))],
      },
    );

    expect(connectExcerpt(document)).toEqual(Option.some("See Rollout plan"));
  });

  it("has nothing to say for an attachment-only or malformed document", () => {
    expect(connectExcerpt(doc({ type: "image", attrs: { id: "file_1" } }))).toEqual(Option.none());
    expect(connectExcerpt(doc(paragraph(text("   "))))).toEqual(Option.none());
    expect(connectExcerpt({ type: "doc", content: "not a list" })).toEqual(Option.none());
    expect(connectExcerpt(null)).toEqual(Option.none());
  });

  it("clips a long post at a word boundary", () => {
    const excerpt = Option.getOrThrow(connectExcerpt(doc(paragraph(text("word ".repeat(80))))));

    expect(excerpt.length).toBeLessThanOrEqual(220);
    expect(excerpt).toMatch(/word…$/u);
  });
});
