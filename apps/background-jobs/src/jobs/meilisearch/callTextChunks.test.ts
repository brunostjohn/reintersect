import { describe, expect, it } from "@effect/vitest";
import {
  CALL_TEXT_CHUNK_OVERLAP_WORDS,
  CALL_TEXT_CHUNK_WORDS,
  chunkCallText,
} from "./callTextChunks";

const words = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => `w${from + index}`).join(" ");

describe("chunkCallText", () => {
  it("keeps short text whole and exactly as written", () => {
    expect(
      chunkCallText([
        { key: 4, startMs: 100, text: "Ship it\non Friday." },
        { key: 5, startMs: 900, text: "  " },
        { key: 6, startMs: 1200, text: "After the review." },
      ]),
    ).toStrictEqual([
      { key: 4, part: 0, startMs: 100, text: "Ship it\non Friday. After the review." },
    ]);
  });

  it("returns nothing for text without words", () => {
    expect(chunkCallText([{ key: 0, startMs: 0, text: " \n " }])).toStrictEqual([]);
  });

  it("packs whole sources into windows that start at a source boundary", () => {
    const chunks = chunkCallText([
      { key: 0, startMs: 0, text: words(0, 40) },
      { key: 1, startMs: 10, text: words(40, 40) },
      { key: 2, startMs: 20, text: words(80, 40) },
    ]);

    expect(chunks.map(({ key, part, startMs }) => ({ key, part, startMs }))).toStrictEqual([
      { key: 0, part: 0, startMs: 0 },
      { key: 2, part: 0, startMs: 20 },
    ]);
    expect(chunks[0]?.text).toBe(words(0, 80));
    expect(chunks[1]?.text).toBe(
      `${words(80 - CALL_TEXT_CHUNK_OVERLAP_WORDS, 12)} ${words(80, 40)}`,
    );
  });

  it("splits one long source into numbered parts that overlap so phrases across a cut still match", () => {
    const chunks = chunkCallText([{ key: 7, startMs: 5, text: words(0, 250) }]);

    expect(chunks.map(({ key, part }) => `${key}:${part}`)).toStrictEqual(["7:0", "7:1", "7:2"]);
    expect(chunks[1]?.text).toBe(words(CALL_TEXT_CHUNK_WORDS - 12, 112));
    expect(chunks[1]?.text).toContain("w99 w100");
    expect(chunks[2]?.text).toBe(words(188, 62));
  });
});
