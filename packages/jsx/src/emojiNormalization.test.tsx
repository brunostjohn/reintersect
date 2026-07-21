/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import { Bold, CodeBlock, Document, Emoji, Link, Paragraph } from "@reintersect/jsx";
import {
  inspectReintersectDocumentInput,
  ReintersectEmojiCharacters,
  renderReintersect,
} from "@reintersect/jsx/internal";
import { Array, Effect, pipe } from "effect";

const inspect = (input: Parameters<typeof inspectReintersectDocumentInput>[0]) =>
  inspectReintersectDocumentInput(input);

describe("verbatim emoji normalization", () => {
  it.effect("recognizes every generated canonical sequence", () =>
    Effect.gen(function* () {
      const text = pipe(
        ReintersectEmojiCharacters,
        Array.map(([, character]) => character),
        Array.join(" "),
      );
      const input = yield* renderReintersect(<Paragraph>{text}</Paragraph>);
      const names = pipe(
        inspect(input).content?.[0]?.content ?? [],
        Array.filter((node) => node.type === "emoji"),
        Array.map((node) => node.attrs?.name),
      );

      expect(names).toEqual(
        pipe(
          ReintersectEmojiCharacters,
          Array.map(([name]) => name),
        ),
      );
    }),
  );

  it.effect("normalizes supported emoji-presented sequences", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(<>Hello 😂🚀 🇮🇪 👨‍👩‍👧‍👦 1️⃣</>);

      expect(inspect(input)).toEqual({
        content: [
          {
            content: [
              { text: "Hello ", type: "text" },
              { attrs: { name: "joy" }, type: "emoji" },
              { attrs: { name: "rocket" }, type: "emoji" },
              { text: " ", type: "text" },
              { attrs: { name: "ireland" }, type: "emoji" },
              { text: " ", type: "text" },
              { attrs: { name: "family_man_woman_girl_boy" }, type: "emoji" },
              { text: " ", type: "text" },
              { attrs: { name: "one" }, type: "emoji" },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("keeps plain legacy symbols as text and normalizes emoji presentation", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(<>❤ © ™ ✈ | ❤️ ©️ ™️ ✈️</>);

      expect(inspect(input).content?.[0]?.content).toEqual([
        { text: "❤ © ™ ✈ | ", type: "text" },
        { attrs: { name: "heart" }, type: "emoji" },
        { text: " ", type: "text" },
        { attrs: { name: "copyright" }, type: "emoji" },
        { text: " ", type: "text" },
        { attrs: { name: "tm" }, type: "emoji" },
        { text: " ", type: "text" },
        { attrs: { name: "airplane" }, type: "emoji" },
      ]);
    }),
  );

  it.effect("preserves explicit text presentation and unsupported sequences", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(<Paragraph>{"☕\uFE0E 👍🏽 👩🏽‍💻"}</Paragraph>);

      expect(inspect(input).content?.[0]?.content).toEqual([
        { text: "☕\uFE0E 👍🏽 👩🏽‍💻", type: "text" },
      ]);
    }),
  );

  it.effect("applies marks and links to normalized emoji nodes", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Document>
          <Paragraph>
            <Bold>😂</Bold>
            <Link href="https://reintersect.com">🚀</Link>
          </Paragraph>
        </Document>,
      );

      expect(inspect(input).content?.[0]?.content).toMatchObject([
        { attrs: { name: "joy" }, marks: [{ type: "bold" }], type: "emoji" },
        {
          attrs: { name: "rocket" },
          marks: [{ attrs: { href: "https://reintersect.com" }, type: "link" }],
          type: "emoji",
        },
      ]);
    }),
  );

  it.effect("matches explicit Emoji output", () =>
    Effect.gen(function* () {
      const verbatim = yield* renderReintersect(
        <Document>
          <Paragraph>😂</Paragraph>
        </Document>,
        { strict: true },
      );
      const explicit = yield* renderReintersect(
        <Document>
          <Paragraph>
            <Emoji name="joy" />
          </Paragraph>
        </Document>,
        { strict: true },
      );

      expect(inspect(verbatim)).toEqual(inspect(explicit));
    }),
  );

  it.effect("keeps code-block content verbatim", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Document>
          <CodeBlock>const face = "😂";</CodeBlock>
        </Document>,
      );

      expect(inspect(input).content?.[0]).toEqual({
        attrs: { language: null },
        content: [{ text: 'const face = "😂";', type: "text" }],
        type: "codeBlock",
      });
    }),
  );
});
