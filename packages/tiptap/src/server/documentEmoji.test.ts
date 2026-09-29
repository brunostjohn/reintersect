import type {
  ReintersectDocument,
  ReintersectJsonObject,
  ReintersectJsonValue,
} from "@reintersect/api";
import { ReintersectEmojiCharacters } from "@reintersect/api/server";
import { Array, Option, pipe } from "effect";
import { describe, expect, it } from "vitest";
import { normalizeDocumentEmojis } from "./documentEmoji";

const isJsonArray = (value: ReintersectJsonValue): value is ReadonlyArray<ReintersectJsonValue> =>
  globalThis.Array.isArray(value);

const isJsonObject = (value: ReintersectJsonValue): value is ReintersectJsonObject =>
  typeof value === "object" && value !== null && !globalThis.Array.isArray(value);

const emojiName = (value: ReintersectJsonObject) => {
  if (value.type !== "emoji") return Option.none<string>();
  const { attrs } = value;
  if (attrs === undefined || !isJsonObject(attrs)) return Option.none<string>();
  return typeof attrs.name === "string" ? Option.some(attrs.name) : Option.none<string>();
};

const collectEmojiNames = (value: ReintersectJsonValue): ReadonlyArray<string> => {
  if (isJsonArray(value)) return pipe(value, Array.flatMap(collectEmojiNames));
  if (!isJsonObject(value)) return [];

  return pipe(
    emojiName(value),
    Option.toArray,
    Array.appendAll(value.content === undefined ? [] : collectEmojiNames(value.content)),
  );
};

describe("public document emoji normalization", () => {
  it("recognizes every generated canonical sequence", () => {
    const text = pipe(
      ReintersectEmojiCharacters,
      Array.map(([, character]) => character),
      Array.join(" "),
    );
    const document = {
      content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
      type: "doc",
    } satisfies ReintersectDocument;
    const names = collectEmojiNames(normalizeDocumentEmojis(document));

    expect(names).toEqual(
      pipe(
        ReintersectEmojiCharacters,
        Array.map(([name]) => name),
      ),
    );
  });

  it("normalizes supported emoji presentation while preserving marks", () => {
    const document = {
      content: [
        {
          content: [
            {
              marks: [{ type: "bold" }],
              text: "Hello 😂 ❤\uFE0F 🇮🇪 👨\u200D👩\u200D👧\u200D👦 1\uFE0F\u20E3",
              type: "text",
            },
          ],
          type: "paragraph",
        },
      ],
      type: "doc",
    } satisfies ReintersectDocument;

    expect(normalizeDocumentEmojis(document)).toEqual({
      content: [
        {
          content: [
            { marks: [{ type: "bold" }], text: "Hello ", type: "text" },
            { attrs: { name: "joy" }, marks: [{ type: "bold" }], type: "emoji" },
            { marks: [{ type: "bold" }], text: " ", type: "text" },
            { attrs: { name: "heart" }, marks: [{ type: "bold" }], type: "emoji" },
            { marks: [{ type: "bold" }], text: " ", type: "text" },
            { attrs: { name: "ireland" }, marks: [{ type: "bold" }], type: "emoji" },
            { marks: [{ type: "bold" }], text: " ", type: "text" },
            {
              attrs: { name: "family_man_woman_girl_boy" },
              marks: [{ type: "bold" }],
              type: "emoji",
            },
            { marks: [{ type: "bold" }], text: " ", type: "text" },
            { attrs: { name: "one" }, marks: [{ type: "bold" }], type: "emoji" },
          ],
          type: "paragraph",
        },
      ],
      type: "doc",
    });
  });

  it("preserves plain symbols, text presentation, and unsupported sequences", () => {
    const text = "❤ © ™ ✈ ☕\uFE0E 👍🏽 👩🏽\u200D💻";
    const document = {
      content: [{ content: [{ text, type: "text" }], type: "paragraph" }],
      type: "doc",
    } satisfies ReintersectDocument;

    expect(normalizeDocumentEmojis(document)).toEqual(document);
  });

  it("keeps code blocks verbatim", () => {
    const document = {
      content: [
        {
          attrs: { language: "typescript" },
          content: [{ text: 'const face = "😂";', type: "text" }],
          type: "codeBlock",
        },
      ],
      type: "doc",
    } satisfies ReintersectDocument;

    expect(normalizeDocumentEmojis(document)).toEqual(document);
  });
});
