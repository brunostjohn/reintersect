/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import {
  Blockquote,
  Bold,
  Document,
  Fragment,
  Heading,
  ListItem,
  Paragraph,
  type ReintersectChild,
} from "@reintersect/jsx";
import { inspectReintersectDocumentInput, renderReintersect } from "@reintersect/jsx/internal";
import { Effect } from "effect";

describe("optional Document roots", () => {
  it.effect("wraps a freestanding mark in an inferred document and paragraph", () =>
    Effect.gen(function* () {
      const input = yield* renderReintersect(<Bold>Hello</Bold>);

      expect(inspectReintersectDocumentInput(input)).toEqual({
        content: [
          {
            content: [{ marks: [{ type: "bold" }], text: "Hello", type: "text" }],
            type: "paragraph",
          },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("flattens fragment, array, and component content before paragraph inference", () =>
    Effect.gen(function* () {
      const bold = <Bold>world</Bold>;
      const InlineComponent = () => ["Hello ", bold] satisfies ReintersectChild;
      const input = yield* renderReintersect(
        <>
          <InlineComponent />
          <Heading>Boundary</Heading>
          after
          <Paragraph>explicit</Paragraph>
        </>,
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
            attrs: { level: 1 },
            content: [{ text: "Boundary", type: "text" }],
            type: "heading",
          },
          { content: [{ text: "after", type: "text" }], type: "paragraph" },
          { content: [{ text: "explicit", type: "text" }], type: "paragraph" },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("treats named and shorthand fragments identically", () =>
    Effect.gen(function* () {
      const named = yield* renderReintersect(
        <Fragment>
          Hello <Bold>world</Bold>
        </Fragment>,
      );
      const shorthand = yield* renderReintersect(
        <>
          Hello <Bold>world</Bold>
        </>,
      );

      expect(inspectReintersectDocumentInput(named)).toEqual(
        inspectReintersectDocumentInput(shorthand),
      );
    }),
  );

  it.effect("preserves explicit block and document boundaries", () =>
    Effect.gen(function* () {
      const implicit = yield* renderReintersect(<Paragraph>explicit</Paragraph>);
      const explicit = yield* renderReintersect(
        <Document>
          <Paragraph>explicit</Paragraph>
        </Document>,
      );
      const blockquote = yield* renderReintersect(<Blockquote>quoted</Blockquote>);

      expect(inspectReintersectDocumentInput(implicit)).toEqual(
        inspectReintersectDocumentInput(explicit),
      );
      expect(inspectReintersectDocumentInput(blockquote)).toEqual({
        content: [
          {
            content: [{ content: [{ text: "quoted", type: "text" }], type: "paragraph" }],
            type: "blockquote",
          },
        ],
        type: "doc",
      });
    }),
  );

  it.effect("keeps empty and structurally invalid implicit documents invalid", () =>
    Effect.gen(function* () {
      const empty = yield* renderReintersect(<Fragment>{false}</Fragment>).pipe(Effect.flip);
      const listItem = yield* renderReintersect(<ListItem>orphaned</ListItem>).pipe(Effect.flip);

      expect(empty).toMatchObject({
        _tag: "ReintersectDocumentEmptyError",
        path: [],
      });
      expect(listItem).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        child: "listItem",
        constraint: "blocks-only",
        parent: "document",
        path: ["children", 0],
      });
    }),
  );

  it.effect("keeps strict rendering explicit-root-only", () =>
    Effect.gen(function* () {
      const mark = yield* renderReintersect(<Bold>Hello</Bold>, { strict: true }).pipe(Effect.flip);
      const fragment = yield* renderReintersect(
        <Fragment>
          <Paragraph>Hello</Paragraph>
        </Fragment>,
        { strict: true },
      ).pipe(Effect.flip);
      const explicit = yield* renderReintersect(
        <Document>
          <Paragraph>Hello</Paragraph>
        </Document>,
        { strict: true },
      );

      expect(mark).toMatchObject({
        _tag: "ReintersectDocumentInvalidRootError",
        path: [],
        reason: "not-document",
      });
      expect(fragment).toMatchObject({
        _tag: "ReintersectDocumentInvalidRootError",
        path: [],
        reason: "not-document",
      });
      expect(inspectReintersectDocumentInput(explicit).type).toBe("doc");
    }),
  );

  it.effect("rejects a nested Document inside an implicit fragment root", () =>
    Effect.gen(function* () {
      const error = yield* renderReintersect(
        <Fragment>
          <Document>
            <Paragraph>nested</Paragraph>
          </Document>
        </Fragment>,
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "ReintersectDocumentInvalidStructureError",
        child: "document",
        constraint: "blocks-only",
        parent: "document",
      });
    }),
  );
});
