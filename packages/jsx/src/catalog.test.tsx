/** @jsxImportSource @reintersect/jsx */

import { describe, expect, it } from "@effect/vitest";
import { Bold, Document, Paragraph, type ReintersectChildrenProps } from "@reintersect/jsx";
import {
  type CatalogCompiler,
  createCatalogElement,
  renderReintersect,
  renderReintersectTree,
} from "@reintersect/jsx/internal";
import { Array, Effect, pipe } from "effect";

interface SectionProps extends ReintersectChildrenProps {
  readonly title: string;
}

const Section = (props: SectionProps) => createCatalogElement("uiSection", props);

const stubCatalog: CatalogCompiler = {
  compile: ({ children, name, properties }) =>
    Effect.succeed({
      category: "block" as const,
      node: {
        attrs: properties as Readonly<Record<string, unknown>>,
        content: pipe(
          children,
          Array.map(({ node }) => node),
        ),
        type: name,
      },
    }),
};

describe("catalog elements", () => {
  it.effect("compiles catalog elements through the supplied compiler", () =>
    Effect.gen(function* () {
      const AsyncTitle = async () => "Status";
      const compiled = yield* renderReintersectTree(
        <Section title="Deploy">
          <Paragraph>
            <AsyncTitle /> is <Bold>green</Bold>
          </Paragraph>
        </Section>,
        { catalog: stubCatalog },
      );

      expect(
        pipe(
          compiled,
          Array.map(({ category, node }) => ({ category, node })),
        ),
      ).toEqual([
        {
          category: "block",
          node: {
            attrs: { title: "Deploy" },
            content: [
              {
                content: [
                  { text: "Status is ", type: "text" },
                  { marks: [{ type: "bold" }], text: "green", type: "text" },
                ],
                type: "paragraph",
              },
            ],
            type: "uiSection",
          },
        },
      ]);
    }),
  );

  it.effect("passes the child path to the compiler", () =>
    Effect.gen(function* () {
      const paths: Array<ReadonlyArray<string | number>> = [];
      const recordingCatalog: CatalogCompiler = {
        compile: (input) => {
          paths.push(input.path);
          return stubCatalog.compile(input);
        },
      };
      yield* renderReintersectTree(
        [
          Section({ title: "One" }),
          Section({ children: <Section title="Nested" />, title: "Two" }),
        ],
        { catalog: recordingCatalog },
      );

      expect(paths).toEqual([[0], [1, "children", 0], [1]]);
    }),
  );

  it.effect("rejects catalog elements in document rendering", () =>
    Effect.gen(function* () {
      const nested = yield* renderReintersect(
        <Document>
          <Section title="Deploy" />
        </Document>,
      ).pipe(Effect.flip);
      const root = yield* renderReintersect(<Section title="Deploy" />).pipe(Effect.flip);

      expect(nested).toMatchObject({
        _tag: "ReintersectDocumentInvalidElementError",
        element: "uiSection",
        path: ["children", 0],
        reason: "unsupported-element",
      });
      expect(root).toMatchObject({
        _tag: "ReintersectDocumentInvalidElementError",
        element: "uiSection",
        reason: "unsupported-element",
      });
    }),
  );
});
