/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import {
  Blockquote,
  Bold,
  CodeBlock,
  Document,
  Emoji,
  File,
  Image,
  Link,
  Mention,
  Paragraph,
} from "@reintersect/jsx";
import { inspectReintersectDocumentInput, renderReintersect } from "@reintersect/jsx/internal";
import { Effect } from "effect";

describe("Reintersect JSX", () => {
  it.effect("renders built-in reply content to the stored shape", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Document>
          <Paragraph>
            Hello <Bold>world</Bold> <Emoji name="wave" /> <Mention id="person-id" type="person" />{" "}
            <Link href="https://reintersect.com">home</Link>
          </Paragraph>
          <CodeBlock language="typescript">const answer = 42;</CodeBlock>
        </Document>,
      );

      expect(inspectReintersectDocumentInput(input)).toEqual({
        content: [
          {
            content: [
              { text: "Hello ", type: "text" },
              { marks: [{ type: "bold" }], text: "world", type: "text" },
              { text: " ", type: "text" },
              { attrs: { name: "wave" }, type: "emoji" },
              { text: " ", type: "text" },
              {
                attrs: {
                  contextLabel: null,
                  emoji: null,
                  id: "person-id",
                  itemType: "person",
                  text: null,
                },
                type: "mention",
              },
              { text: " ", type: "text" },
              {
                marks: [
                  {
                    attrs: {
                      class: null,
                      href: "https://reintersect.com",
                      rel: "noopener noreferrer nofollow",
                      target: "_blank",
                      title: null,
                    },
                    type: "link",
                  },
                ],
                text: "home",
                type: "text",
              },
            ],
            type: "paragraph",
          },
          {
            attrs: { language: "typescript" },
            content: [{ text: "const answer = 42;", type: "text" }],
            type: "codeBlock",
          },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("keeps binary sources opaque until the SDK uploads them", () =>
    Effect.gen(function* () {
      const image = new Uint8Array([1, 2, 3]);
      const file = new ArrayBuffer(2);
      const input = yield* renderReintersect(
        <Document>
          <Image alt="Graph" name="graph.png" source={image} type="image/png" />
          <File name="notes.txt" source={file} type="text/plain" />
        </Document>,
      );
      const content = inspectReintersectDocumentInput(input).content ?? [];

      expect(content[0]?.attrs?.source).toBe(image);
      expect(content[1]?.attrs?.source).toBe(file);
    }),
  );

  it.effect("rejects invalid hierarchy with a semantic error", () =>
    Effect.gen(function* () {
      const error = yield* renderReintersect(
        <Document>
          <Blockquote>
            <Mention id="person-id" type="person" />
          </Blockquote>
        </Document>,
        { strict: true },
      ).pipe(Effect.flip);

      expect(error._tag).toBe("ReintersectDocumentInvalidStructureError");
    }),
  );

  it.effect("rejects unsafe links directly", () =>
    Effect.gen(function* () {
      const error = yield* renderReintersect(
        <Document>
          <Paragraph>
            <Link href="javascript:alert(1)">unsafe</Link>
          </Paragraph>
        </Document>,
      ).pipe(Effect.flip);

      expect(error._tag).toBe("ReintersectDocumentUnsafeLinkError");
    }),
  );

  it.effect("rejects unsafe links after trimming surrounding whitespace", () =>
    Effect.gen(function* () {
      const error = yield* renderReintersect(
        <Document>
          <Paragraph>
            <Link href=" javascript:alert(1) ">unsafe</Link>
          </Paragraph>
        </Document>,
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentUnsafeLinkError",
        href: "javascript:alert(1)",
        reason: "unsupported-protocol",
      });
    }),
  );
});
