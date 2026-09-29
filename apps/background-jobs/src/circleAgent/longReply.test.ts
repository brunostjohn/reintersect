import { describe, expect, it } from "@effect/vitest";
import { countSentences, isLongReply } from "./longReply";

describe("countSentences", () => {
  it("counts prose sentences and keeps abbreviations whole", () => {
    expect(countSentences("Hi there. This is two! And three? e.g. still three.")).toBe(4);
  });

  it("does not split a sentence that wraps across lines", () => {
    expect(countSentences("This sentence wraps\nacross two lines. Then one more.")).toBe(2);
  });

  it("counts each list item at least once", () => {
    expect(countSentences("Steps:\n- first\n- second\n1. third")).toBe(4);
  });

  it("ignores link targets, inline tags and fenced code", () => {
    const markdown = [
      'See [the plan](https://example.com/a.b.c) with <Mention type="person" id="m1" />.',
      "```ts\nconst a = 1. b = 2.\n```",
    ].join("\n\n");

    expect(countSentences(markdown)).toBe(1);
  });

  it("returns zero for blank text", () => {
    expect(countSentences("  \n\n ")).toBe(0);
  });
});

describe("isLongReply", () => {
  it("treats more than three sentences as long", () => {
    expect(isLongReply("One. Two. Three.")).toBe(false);
    expect(isLongReply("One. Two. Three. Four.")).toBe(true);
  });

  it("keeps a short joke back short", () => {
    expect(isLongReply("Ha, fair enough :sweat_smile:")).toBe(false);
  });
});
