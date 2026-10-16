import { describe, expect, it } from "@effect/vitest";
import { Node } from "@tiptap/pm/model";
import { FastCheck, Record } from "effect";
import {
  APPROVAL_TREE,
  BLOCK_UI_NODE_FIXTURES,
  GITHUB_PR_TREE,
  line,
  node,
  POLL_TREE,
  paragraph,
  text,
} from "./__fixtures__";
import { BLOCK_UI_MARKS, BLOCK_UI_NODES, BLOCK_UI_REUSED_NODES } from "./names.ts";
import { blockUiText } from "./projection.ts";
import { sanitizeBlockUiDocument } from "./sanitize.ts";
import { blockUiSchema } from "./schema.ts";

const root = (content: ReadonlyArray<unknown>) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Sanitized" },
  content,
});

describe("sanitizeBlockUiDocument", () => {
  it.each(
    Record.toEntries({
      ...BLOCK_UI_NODE_FIXTURES,
      githubPullRequest: GITHUB_PR_TREE,
      poll: POLL_TREE,
      approval: APPROVAL_TREE,
    }),
  )("leaves the valid %s fixture unchanged", (_, fixture) => {
    expect(sanitizeBlockUiDocument(fixture)).toEqual(fixture);
  });

  it("replaces unknown block nodes and keeps their siblings", () => {
    expect(
      sanitizeBlockUiDocument(root([line("Before"), { type: "uiCarousel", content: [line("x")] }])),
    ).toEqual(root([line("Before"), { type: "uiUnsupported" }]));
  });

  it("replaces unknown nodes inside inline content with the inline fallback", () => {
    expect(
      sanitizeBlockUiDocument(
        root([
          node("uiText", undefined, [text("Hi "), { type: "uiSparkle", attrs: { level: 3 } }]),
          node("uiProse", undefined, [paragraph(text("A"), { type: "footnote" })]),
        ]),
      ),
    ).toEqual(
      root([
        node("uiText", undefined, [text("Hi "), { type: "uiUnsupportedInline" }]),
        node("uiProse", undefined, [paragraph(text("A"), { type: "uiUnsupportedInline" })]),
      ]),
    );
  });

  it("drops unknown marks, unsafe links and empty text", () => {
    expect(
      sanitizeBlockUiDocument(
        root([
          {
            type: "uiText",
            content: [
              {
                type: "text",
                text: "x",
                marks: [
                  { type: "bold" },
                  { type: "highlight" },
                  { type: "link", attrs: { href: "javascript:alert(1)" } },
                  "garbage",
                ],
              },
              { type: "text", text: "" },
              { type: "text" },
            ],
          },
        ]),
      ),
    ).toEqual(root([node("uiText", undefined, [text("x", [{ type: "bold" }])])]));
  });

  it("treats the removed spacer as unsupported and drops the removed underline mark", () => {
    expect(
      sanitizeBlockUiDocument(
        root([
          node("uiStack", undefined, [line("Above"), { type: "uiSpacer" }]),
          node("uiText", undefined, [
            { type: "text", text: "x", marks: [{ type: "underline" }, { type: "italic" }] },
          ]),
        ]),
      ),
    ).toEqual(
      root([
        node("uiStack", undefined, [line("Above"), { type: "uiUnsupported" }]),
        node("uiText", undefined, [text("x", [{ type: "italic" }])]),
      ]),
    );
  });

  it("treats a nested root as unsupported", () => {
    expect(sanitizeBlockUiDocument(root([root([line("x")])]))).toEqual(
      root([{ type: "uiUnsupported" }]),
    );
  });

  it("drops garbage children and ignores malformed fields", () => {
    expect(
      sanitizeBlockUiDocument(
        root([
          null,
          3,
          "text",
          [],
          { type: 7 },
          { type: "uiDivider", attrs: "x", content: [line("y")] },
        ]),
      ),
    ).toEqual(root([{ type: "uiDivider" }]));
  });

  it("builds an empty block from input that is not a block", () => {
    const empty = { type: "uiBlock", attrs: { catalog: 1, summary: "" }, content: [] };

    expect(sanitizeBlockUiDocument(undefined)).toEqual(empty);
    expect(sanitizeBlockUiDocument("uiBlock")).toEqual(empty);
    expect(
      sanitizeBlockUiDocument({ type: "uiBlock", attrs: { summary: 4 }, content: "x" }),
    ).toEqual(empty);
  });

  it("keeps the content of a future root type", () => {
    expect(
      sanitizeBlockUiDocument({
        type: "uiBlock2",
        attrs: { catalog: 2, summary: "Later" },
        content: [line("x")],
      }),
    ).toEqual({
      type: "uiBlock",
      attrs: { catalog: 1, summary: "Later" },
      content: [line("x")],
    });
  });
});

const markArbitrary = FastCheck.oneof(
  FastCheck.record(
    {
      type: FastCheck.constantFrom(...BLOCK_UI_MARKS, "highlight", "comment"),
      attrs: FastCheck.oneof(
        FastCheck.dictionary(FastCheck.string(), FastCheck.jsonValue()),
        FastCheck.anything(),
      ),
    },
    { requiredKeys: ["type"] },
  ),
  FastCheck.anything(),
);

const nodeTypeArbitrary = FastCheck.oneof(
  { arbitrary: FastCheck.constantFrom(...BLOCK_UI_NODES, ...BLOCK_UI_REUSED_NODES), weight: 6 },
  {
    arbitrary: FastCheck.constantFrom("uiCarousel", "poll", "doc", "table", "", "__proto__"),
    weight: 1,
  },
  { arbitrary: FastCheck.string(), weight: 1 },
);

const { tree } = FastCheck.letrec((tie) => ({
  tree: FastCheck.oneof(
    { depthSize: "medium", withCrossShrink: true },
    { arbitrary: FastCheck.anything(), weight: 1 },
    FastCheck.record(
      {
        type: FastCheck.constant("text"),
        text: FastCheck.oneof(FastCheck.string(), FastCheck.anything()),
        marks: FastCheck.oneof(
          FastCheck.array(markArbitrary, { maxLength: 3 }),
          FastCheck.anything(),
        ),
      },
      { requiredKeys: ["type"] },
    ),
    {
      arbitrary: FastCheck.record(
        {
          type: nodeTypeArbitrary,
          attrs: FastCheck.oneof(
            FastCheck.dictionary(FastCheck.string(), FastCheck.jsonValue()),
            FastCheck.anything(),
          ),
          content: FastCheck.oneof(
            { arbitrary: FastCheck.array(tie("tree"), { maxLength: 4 }), weight: 4 },
            { arbitrary: FastCheck.anything(), weight: 1 },
          ),
          marks: FastCheck.array(markArbitrary, { maxLength: 2 }),
        },
        { requiredKeys: ["type"] },
      ),
      weight: 4,
    },
  ),
}));

const documentArbitrary = FastCheck.oneof(
  { arbitrary: FastCheck.anything(), weight: 1 },
  {
    arbitrary: FastCheck.record({
      type: FastCheck.constant("uiBlock"),
      attrs: FastCheck.oneof(
        FastCheck.record({ catalog: FastCheck.anything(), summary: FastCheck.anything() }),
        FastCheck.anything(),
      ),
      content: FastCheck.array(tree, { maxLength: 5 }),
    }),
    weight: 5,
  },
);

describe("sanitizeBlockUiDocument fuzzing", () => {
  it.prop(
    "always yields a document the schema can parse and project",
    [documentArbitrary],
    ([json]) => {
      const sanitized = sanitizeBlockUiDocument(json);

      expect(() => Node.fromJSON(blockUiSchema(), sanitized)).not.toThrow();
      expect(() => blockUiText(sanitized)).not.toThrow();
      expect(sanitizeBlockUiDocument(sanitized)).toEqual(sanitized);
    },
    { fastCheck: { numRuns: 400 } },
  );
});
