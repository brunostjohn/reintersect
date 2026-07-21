/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import {
  Blockquote,
  Bold,
  Document,
  Emoji,
  For,
  HardBreak,
  Heading,
  Link,
  ListItem,
  Mention,
  Paragraph,
  type ReintersectChild,
  Show,
  UnorderedList,
} from "@reintersect/jsx";
import { inspectReintersectDocumentInput, renderReintersect } from "@reintersect/jsx/internal";
import { Effect } from "effect";

describe("paragraph inference", () => {
  it.effect("wraps maximal inline runs while preserving explicit block boundaries", () =>
    Effect.gen(function* () {
      const bold = <Bold>world</Bold>;
      const emoji = <Emoji name="wave" />;
      const first = ["Hello ", bold] satisfies ReintersectChild;
      const second = ["after ", emoji] satisfies ReintersectChild;
      const input = yield* renderReintersect(
        <Document>
          {first}
          <Heading level={2}>Boundary</Heading>
          {second}
          <Paragraph>explicit</Paragraph>
          tail
        </Document>,
      );

      expect(inspectReintersectDocumentInput(input)).toEqual({
        content: [
          {
            content: [
              { text: "Hello ", type: "text" },
              { marks: [{ type: "bold" }], text: "world", type: "text" },
            ],
            type: "paragraph",
          },
          {
            attrs: { level: 2 },
            content: [{ text: "Boundary", type: "text" }],
            type: "heading",
          },
          {
            content: [
              { text: "after ", type: "text" },
              { attrs: { name: "wave" }, type: "emoji" },
            ],
            type: "paragraph",
          },
          { content: [{ text: "explicit", type: "text" }], type: "paragraph" },
          { content: [{ text: "tail", type: "text" }], type: "paragraph" },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("flattens components, control flow, arrays, and falsy children into one run", () =>
    Effect.gen(function* () {
      const bold = <Bold>B</Bold>;
      const InlineComponent = () => ["A", [bold]] satisfies ReintersectChild;
      const input = yield* renderReintersect(
        <Document>
          <InlineComponent />
          <Show when={true}>C</Show>
          <For each={[2, 3]}>{(value) => value}</For>
          {false}
        </Document>,
      );

      expect(inspectReintersectDocumentInput(input)).toEqual({
        content: [
          {
            content: [
              { text: "A", type: "text" },
              { marks: [{ type: "bold" }], text: "B", type: "text" },
              { text: "C23", type: "text" },
            ],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("keeps inline nodes and marks in the inferred run", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Document>
          before <HardBreak />
          <Mention id="person-id" type="person" /> <Link href="https://reintersect.com">after</Link>
        </Document>,
      );
      const content = inspectReintersectDocumentInput(input).content?.[0]?.content;

      expect(content).toMatchObject([
        { text: "before ", type: "text" },
        { type: "hardBreak" },
        {
          attrs: { id: "person-id", itemType: "person" },
          type: "mention",
        },
        { text: " ", type: "text" },
        { marks: [{ type: "link" }], text: "after", type: "text" },
      ]);
    }),
  );

  it.effect("treats explicit strict false like the default", () =>
    Effect.gen(function* () {
      const content = <Document>plain</Document>;
      const implicit = yield* renderReintersect(content);
      const explicit = yield* renderReintersect(content, { strict: false });

      expect(inspectReintersectDocumentInput(explicit)).toEqual(
        inspectReintersectDocumentInput(implicit),
      );
    }),
  );

  it.effect("keeps non-finite-number failures at the original child path", () =>
    Effect.gen(function* () {
      const nested = [[Number.NaN]] satisfies ReintersectChild;
      const error = yield* renderReintersect(<Document>{nested}</Document>).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentNonFiniteNumberError",
        path: ["children", 0, 0, 0],
      });
    }),
  );

  it.effect("infers paragraphs inside blockquotes", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Document>
          <Blockquote>
            quoted <Bold>words</Bold>
          </Blockquote>
        </Document>,
      );

      expect(inspectReintersectDocumentInput(input).content?.[0]).toEqual({
        content: [
          {
            content: [
              { text: "quoted ", type: "text" },
              { marks: [{ type: "bold" }], text: "words", type: "text" },
            ],
            type: "paragraph",
          },
        ],
        type: "blockquote",
      });
    }),
  );

  it.effect("infers list-item runs and inserts a leading paragraph before a block", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Document>
          <UnorderedList>
            <ListItem>inline first</ListItem>
            <ListItem>
              <Heading>block first</Heading>
            </ListItem>
            <ListItem>
              <Paragraph>explicit</Paragraph>
              after
            </ListItem>
          </UnorderedList>
        </Document>,
      );
      const items = inspectReintersectDocumentInput(input).content?.[0]?.content;

      expect(items?.[0]?.content).toEqual([
        { content: [{ text: "inline first", type: "text" }], type: "paragraph" },
      ]);
      expect(items?.[1]?.content).toEqual([
        { type: "paragraph" },
        {
          attrs: { level: 1 },
          content: [{ text: "block first", type: "text" }],
          type: "heading",
        },
      ]);
      expect(items?.[2]?.content).toEqual([
        { content: [{ text: "explicit", type: "text" }], type: "paragraph" },
        { content: [{ text: "after", type: "text" }], type: "paragraph" },
      ]);
    }),
  );

  it.effect("keeps list containers and empty list items invalid", () =>
    Effect.gen(function* () {
      const forgedList = UnorderedList({ children: "invalid" } as never);
      const listError = yield* renderReintersect(<Document>{forgedList}</Document>).pipe(
        Effect.flip,
      );
      const emptyItemError = yield* renderReintersect(
        <Document>
          <UnorderedList>
            <ListItem>{false}</ListItem>
          </UnorderedList>
        </Document>,
      ).pipe(Effect.flip);

      expect(listError).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        constraint: "list-items-only",
        parent: "bulletList",
        path: ["children", 0, "children", 0],
      });
      expect(emptyItemError).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        constraint: "list-item-leading-paragraph",
        parent: "listItem",
        path: ["children", 0, "children", 0, "children"],
      });
    }),
  );

  it.effect("rejects invalid list-item child categories after inference", () =>
    Effect.gen(function* () {
      const error = yield* renderReintersect(
        <Document>
          <UnorderedList>
            <ListItem>
              <ListItem>nested</ListItem>
            </ListItem>
          </UnorderedList>
        </Document>,
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        child: "listItem",
        constraint: "blocks-only",
        parent: "listItem",
      });
    }),
  );
});

describe("strict paragraph rendering", () => {
  it.effect("rejects freestanding root content at its precise path", () =>
    Effect.gen(function* () {
      const error = yield* renderReintersect(<Document>plain</Document>, {
        strict: true,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        child: "text",
        constraint: "blocks-only",
        parent: "document",
        path: ["children", 0],
      });
    }),
  );

  it.effect("preserves strict mode through arrays and fragments", () =>
    Effect.gen(function* () {
      const blockquote = <Blockquote>nested</Blockquote>;
      const nested = [[blockquote]] satisfies ReintersectChild;
      const fragment = <>{nested}</>;
      const error = yield* renderReintersect(<Document>{fragment}</Document>, {
        strict: true,
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        child: "text",
        constraint: "blocks-only",
        parent: "blockquote",
        path: ["children", 0, "children", 0, 0, 0, "children", 0],
      });
    }),
  );

  it.effect("requires an explicit leading list-item paragraph", () =>
    Effect.gen(function* () {
      const error = yield* renderReintersect(
        <Document>
          <UnorderedList>
            <ListItem>
              <Heading>heading</Heading>
            </ListItem>
          </UnorderedList>
        </Document>,
        { strict: true },
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        child: "heading",
        constraint: "list-item-leading-paragraph",
        parent: "listItem",
        path: ["children", 0, "children", 0, "children", 0],
      });
    }),
  );

  it.effect("reports later freestanding list-item content as blocks-only", () =>
    Effect.gen(function* () {
      const error = yield* renderReintersect(
        <Document>
          <UnorderedList>
            <ListItem>
              <Paragraph>lead</Paragraph>
              tail
            </ListItem>
          </UnorderedList>
        </Document>,
        { strict: true },
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        child: "text",
        constraint: "blocks-only",
        parent: "listItem",
        path: ["children", 0, "children", 0, "children", 0, 1],
      });
    }),
  );

  it.effect("accepts explicitly wrapped content", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(
        <Document>
          <Paragraph>explicit</Paragraph>
          <Blockquote>
            <Paragraph>quoted</Paragraph>
          </Blockquote>
          <UnorderedList>
            <ListItem>
              <Paragraph>listed</Paragraph>
            </ListItem>
          </UnorderedList>
        </Document>,
        { strict: true },
      );

      expect(inspectReintersectDocumentInput(input).content).toHaveLength(3);
    }),
  );
});
