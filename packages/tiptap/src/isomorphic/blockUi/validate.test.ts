import type { BlockUiDocument, BlockUiNode } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { Node } from "@tiptap/pm/model";
import { Array, Effect, Either, Record, Schema } from "effect";
import {
  APPROVAL_TREE,
  AUDIENCE_SLOT_TREE,
  AUDIENCE_TREE,
  actionButton,
  actions,
  BLOCK_UI_NODE_FIXTURES,
  block,
  GITHUB_PR_TREE,
  header,
  line,
  link,
  node,
  POLL_TREE,
  paragraph,
  submitButton,
  text,
} from "./__fixtures__";
import { BlockUiDocumentSchema } from "./document.ts";
import {
  BLOCK_UI_NODES,
  BLOCK_UI_ROOT,
  BLOCK_UI_UNSUPPORTED,
  BLOCK_UI_UNSUPPORTED_INLINE,
} from "./names.ts";
import { blockUiSchema } from "./schema.ts";
import { validateBlockUiDocument } from "./validate.ts";

const VALID_FIXTURES = {
  ...BLOCK_UI_NODE_FIXTURES,
  githubPullRequest: GITHUB_PR_TREE,
  poll: POLL_TREE,
  approval: APPROVAL_TREE,
  audience: AUDIENCE_TREE,
};

const nodeTypes = (nodes: ReadonlyArray<BlockUiNode>): ReadonlyArray<string> =>
  Array.flatMap(nodes, (child) => [child.type, ...nodeTypes(child.content ?? [])]);

const withoutEmptyAttrs = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (key, field) =>
      key === "attrs" && Object.values(field).every((entry) => entry === undefined)
        ? undefined
        : field,
    ),
  );

const invalidIssue = (json: unknown) =>
  validateBlockUiDocument(json).pipe(
    Effect.flip,
    Effect.map(({ reason, rule, path, message }) => ({ reason, rule, path, message })),
  );

const withRoot = (content: ReadonlyArray<unknown>) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Invalid" },
  content,
});

const form = (ref: string, fields: ReadonlyArray<BlockUiNode>) =>
  node("uiForm", { action: { ref } }, [...fields, actions(submitButton("Send"))]);

const reasonField = (input = "reason") => node("uiTextInput", { input, label: "Reason" });

const copyButton = (label: string, attrs = {}) =>
  node("uiButton", { buttonType: "copy", label, copy: "x", ...attrs });

const tabs = (...content: ReadonlyArray<BlockUiNode>) =>
  node("uiTabs", undefined, [
    node("uiTab", { label: "One" }, content),
    node("uiTab", { label: "Two" }, [line("Other")]),
  ]);

const list = (...items: ReadonlyArray<BlockUiNode>) =>
  node(
    "bulletList",
    undefined,
    Array.map(items, (item) => node("listItem", undefined, [paragraph(text("Item")), item])),
  );

const leafList = () =>
  node("bulletList", undefined, [node("listItem", undefined, [paragraph(text("Leaf"))])]);

describe("block UI golden fixtures", () => {
  it("cover every catalog node", () => {
    const covered = new Set(
      Array.flatMap([...Record.values(VALID_FIXTURES), AUDIENCE_SLOT_TREE], (doc) =>
        nodeTypes(doc.content),
      ),
    );
    const reserved = [BLOCK_UI_ROOT, BLOCK_UI_UNSUPPORTED, BLOCK_UI_UNSUPPORTED_INLINE];

    expect(
      Array.filter(BLOCK_UI_NODES, (name) => !(reserved.includes(name) || covered.has(name))),
    ).toEqual([]);
  });

  it.effect.each(Record.toEntries(VALID_FIXTURES))("validates %s", ([, fixture]) =>
    Effect.gen(function* () {
      expect(yield* validateBlockUiDocument(fixture)).toEqual(fixture);
    }),
  );

  it.each(Record.toEntries(VALID_FIXTURES))("round-trips %s through the schema", (_, fixture) => {
    const parsed = Node.fromJSON(blockUiSchema(), fixture);

    parsed.check();
    expect(withoutEmptyAttrs(parsed.toJSON())).toEqual(fixture);
  });

  it.each(Record.toEntries(VALID_FIXTURES))(
    "decodes %s with BlockUiDocumentSchema",
    (_, fixture) => {
      expect(Either.isRight(Schema.decodeUnknownEither(BlockUiDocumentSchema)(fixture))).toBe(true);
    },
  );
});

const INVALID_CASES: ReadonlyArray<
  readonly [
    string,
    unknown,
    { readonly reason: string; readonly path: ReadonlyArray<string | number> },
  ]
> = [
  ["a non-object", "uiBlock", { reason: "malformed", path: [] }],
  [
    "a wrong root",
    { type: "doc", attrs: { catalog: 1, summary: "x" }, content: [] },
    { reason: "malformed", path: ["type"] },
  ],
  [
    "a missing summary",
    { type: "uiBlock", attrs: { catalog: 1 }, content: [] },
    { reason: "invalidAttrs", path: ["attrs", "summary"] },
  ],
  [
    "a blank summary",
    { type: "uiBlock", attrs: { catalog: 1, summary: "  " }, content: [line("x")] },
    { reason: "invalidAttrs", path: ["attrs", "summary"] },
  ],
  [
    "an invisible summary",
    { type: "uiBlock", attrs: { catalog: 1, summary: "​ㅤ" }, content: [line("x")] },
    { reason: "invalidAttrs", path: ["attrs", "summary"] },
  ],
  [
    "a future catalog",
    { type: "uiBlock", attrs: { catalog: 2, summary: "x" }, content: [] },
    { reason: "invalidAttrs", path: ["attrs", "catalog"] },
  ],
  [
    "an excess node key",
    withRoot([{ ...line("x"), style: "color: red" }]),
    { reason: "malformed", path: ["content", 0, "style"] },
  ],
  [
    "an unknown node",
    withRoot([line("x"), { type: "uiCarousel" }]),
    { reason: "unknownNode", path: ["content", 1] },
  ],
  [
    "the removed spacer",
    withRoot([node("uiStack", undefined, [line("x"), node("uiSpacer")])]),
    { reason: "unknownNode", path: ["content", 0, "content", 1] },
  ],
  [
    "a posts node",
    withRoot([node("uiStack", undefined, [{ type: "poll", attrs: {} }])]),
    { reason: "unknownNode", path: ["content", 0, "content", 0] },
  ],
  [
    "an unknown mark",
    withRoot([
      node("uiText", undefined, [{ type: "text", text: "x", marks: [{ type: "highlight" }] }]),
    ]),
    { reason: "unknownMark", path: ["content", 0, "content", 0, "marks", 0] },
  ],
  [
    "the removed underline mark",
    withRoot([node("uiText", undefined, [text("x", [{ type: "underline" }])])]),
    { reason: "unknownMark", path: ["content", 0, "content", 0, "marks", 0] },
  ],
  [
    "a javascript link",
    withRoot([
      node("uiText", undefined, [
        text("x", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
      ]),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "content", 0, "marks", 0, "attrs", "href"] },
  ],
  [
    "an http link",
    withRoot([
      node("uiText", undefined, [
        text("x", [{ type: "link", attrs: { href: "http://example.com" } }]),
      ]),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "content", 0, "marks", 0, "attrs", "href"] },
  ],
  [
    "an empty text node",
    withRoot([node("uiText", undefined, [{ type: "text", text: "" }])]),
    { reason: "malformed", path: ["content", 0, "content", 0] },
  ],
  [
    "text on a non-text node",
    withRoot([{ type: "uiDivider", text: "x" }]),
    { reason: "malformed", path: ["content", 0] },
  ],
  [
    "a reserved node",
    withRoot([node(BLOCK_UI_UNSUPPORTED)]),
    { reason: "invalidContent", path: ["content", 0] },
  ],
  [
    "a nested root",
    withRoot([node("uiStack", undefined, [node(BLOCK_UI_ROOT)])]),
    { reason: "invalidContent", path: ["content", 0, "content", 0] },
  ],
  [
    "an unknown tone",
    withRoot([node("uiCallout", { tone: "fuchsia" }, [line("x")])]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "tone"] },
  ],
  [
    "the removed done tone",
    withRoot([node("uiCallout", { tone: "done" }, [line("x")])]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "tone"] },
  ],
  [
    "a style attr",
    withRoot([node("uiStack", { style: "gap: 4px" }, [line("x")])]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "style"] },
  ],
  [
    "a removed gap",
    withRoot([node("uiStack", { gap: "md" }, [line("x")])]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "gap"] },
  ],
  [
    "a removed text tone",
    withRoot([node("uiText", { tone: "danger" }, [text("x")])]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "tone"] },
  ],
  [
    "a removed section divider",
    withRoot([node("uiSection", { title: "S", divider: true }, [line("x")])]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "divider"] },
  ],
  [
    "an unlisted icon",
    withRoot([node("uiCallout", { icon: "skull" }, [line("x")])]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "icon"] },
  ],
  [
    "a removed button emphasis",
    withRoot([line("x"), actions(actionButton("Go", "a0", { emphasis: "primary" }))]),
    { reason: "invalidAttrs", path: ["content", 1, "content", 0, "attrs", "emphasis"] },
  ],
  [
    "a removed disabled flag",
    withRoot([line("x"), actions(actionButton("Go", "a0", { disabled: true }))]),
    { reason: "invalidAttrs", path: ["content", 1, "content", 0, "attrs", "disabled"] },
  ],
  [
    "a link button with an action",
    withRoot([
      line("x"),
      actions(
        node("uiButton", {
          buttonType: "link",
          label: "Go",
          href: "https://example.com",
          action: { ref: "a0" },
        }),
      ),
    ]),
    { reason: "invalidAttrs", path: ["content", 1, "content", 0, "attrs", "action"] },
  ],
  [
    "an action button without an action",
    withRoot([line("x"), actions(node("uiButton", { buttonType: "action", label: "Go" }))]),
    { reason: "invalidAttrs", path: ["content", 1, "content", 0, "attrs", "action"] },
  ],
  [
    "an icon-only button without an icon",
    withRoot([line("x"), actions(copyButton("Copy", { iconOnly: true }))]),
    { reason: "invalidAttrs", path: ["content", 1, "content", 0, "attrs"] },
  ],
  [
    "a malformed action ref",
    withRoot([
      line("x"),
      actions(node("uiButton", { buttonType: "action", label: "Go", action: { ref: "promote" } })),
    ]),
    { reason: "invalidAttrs", path: ["content", 1, "content", 0, "attrs", "action", "ref"] },
  ],
  [
    "a non-https file",
    withRoot([node("uiFile", { name: "x", href: "ftp://example.com/x" })]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "href"] },
  ],
  [
    "an image without alt",
    withRoot([node("uiImage", { src: "https://example.com/a.png", aspect: "1:1", size: "sm" })]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs"] },
  ],
  [
    "a table cell of the wrong kind",
    withRoot([
      node("uiTable", {
        label: "T",
        columns: [{ key: "n", label: "N", kind: "number" }],
        rows: [{ key: "r", cells: { n: "seven" } }],
      }),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs"] },
  ],
  [
    "a table cell for an unknown column",
    withRoot([
      node("uiTable", {
        label: "T",
        columns: [{ key: "n", label: "N", kind: "number" }],
        rows: [{ key: "r", cells: { x: 1 } }],
      }),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs"] },
  ],
  [
    "a removed column align",
    withRoot([
      node("uiTable", {
        label: "T",
        columns: [{ key: "n", label: "N", kind: "number", align: "end" }],
        rows: [],
      }),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "columns", 0, "align"] },
  ],
  [
    "mismatched chart labels",
    withRoot([
      node("uiChart", {
        kind: "line",
        title: "C",
        series: [
          { name: "A", points: [{ label: "Mon", value: 1 }] },
          { name: "B", points: [{ label: "Tue", value: 1 }] },
        ],
      }),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs"] },
  ],
  [
    "a non-finite chart value",
    withRoot([
      node("uiChart", {
        kind: "bar",
        title: "C",
        series: [{ name: "A", points: [{ label: "Mon", value: Number.NaN }] }],
      }),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "series", 0, "points", 0, "value"] },
  ],
  [
    "a donut with two series",
    withRoot([
      node("uiChart", {
        kind: "donut",
        title: "C",
        series: [
          { name: "A", points: [{ label: "x", value: 1 }] },
          { name: "B", points: [{ label: "x", value: 1 }] },
        ],
      }),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs"] },
  ],
  [
    "a heading level 4",
    withRoot([node("uiProse", undefined, [node("heading", { level: 4 }, [text("x")])])]),
    { reason: "invalidAttrs", path: ["content", 0, "content", 0, "attrs", "level"] },
  ],
  [
    "a select value outside its options",
    withRoot([
      node("uiSelect", {
        input: "i:x",
        label: "X",
        scope: "viewer",
        options: [{ value: "a", label: "A" }],
        value: "b",
      }),
    ]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs"] },
  ],
  [
    "a member audience without members",
    withRoot([node("uiDivider", { audience: { kind: "members", memberIds: [] } })]),
    { reason: "invalidAttrs", path: ["content", 0, "attrs", "audience", "memberIds"] },
  ],
  [
    "a paragraph at the top level",
    withRoot([node("paragraph", undefined, [text("x")])]),
    { reason: "invalidContent", path: ["content", 0] },
  ],
  [
    "text directly in a stack",
    withRoot([node("uiStack", undefined, [text("x")])]),
    { reason: "invalidContent", path: ["content", 0, "content", 0] },
  ],
  [
    "a non-button in actions",
    withRoot([actions(line("x"))]),
    { reason: "invalidContent", path: ["content", 0, "content", 0] },
  ],
  [
    "a header without a title",
    withRoot([
      node("uiHeader", undefined, [node("uiHeaderTrailing", undefined, [text("x")])]),
      line("x"),
    ]),
    { reason: "invalidContent", path: ["content", 0, "content", 0] },
  ],
  [
    "slots out of order",
    withRoot([
      node("uiItemList", undefined, [
        node("uiItem", undefined, [
          node("uiItemTitle", undefined, [text("t")]),
          node("uiItemLeading", undefined, [node("uiIcon", { name: "rocket" })]),
        ]),
      ]),
    ]),
    { reason: "invalidContent", path: ["content", 0, "content", 0, "content", 1] },
  ],
  [
    "a header in the middle",
    withRoot([
      line("x"),
      node("uiHeader", undefined, [node("uiHeaderTitle", undefined, [text("t")])]),
    ]),
    { reason: "invalidContent", path: ["content", 1] },
  ],
  ["an empty block", withRoot([]), { reason: "invalidContent", path: [] }],
  [
    "an empty text container",
    withRoot([node("uiText")]),
    { reason: "invalidContent", path: ["content", 0] },
  ],
  [
    "a block node inside text",
    withRoot([node("uiText", undefined, [node("uiDivider")])]),
    { reason: "invalidContent", path: ["content", 0] },
  ],
  [
    "a menu item outside a menu",
    withRoot([node("uiMenuItem", { itemType: "copy", label: "Copy", copy: "x" })]),
    { reason: "invalidContent", path: ["content", 0] },
  ],
  [
    "a form without a zone",
    withRoot([node("uiForm", { action: { ref: "a0" } }, [reasonField()])]),
    { reason: "invalidContent", path: ["content", 0] },
  ],
  [
    "two leading glyphs in a header",
    withRoot([
      node("uiHeader", undefined, [
        node("uiHeaderLeading", undefined, [
          node("uiIcon", { name: "rocket" }),
          node("uiIcon", { name: "flame" }),
        ]),
        node("uiHeaderTitle", undefined, [text("t")]),
      ]),
    ]),
    { reason: "invalidContent", path: ["content", 0, "content", 0] },
  ],
  [
    "two lines in a footer",
    withRoot([line("x"), node("uiFooter", undefined, [line("a"), line("b")])]),
    { reason: "invalidContent", path: ["content", 1, "content", 1] },
  ],
];

describe("validateBlockUiDocument rejections", () => {
  it.effect.each(INVALID_CASES)("rejects %s", ([, json, expected]) =>
    Effect.gen(function* () {
      expect(yield* invalidIssue(json)).toMatchObject(expected);
    }),
  );

  it.effect("fails with a BlockUiInvalid carrying every issue of the failing stage", () =>
    Effect.gen(function* () {
      const error = yield* validateBlockUiDocument(
        withRoot([{ type: "uiOne" }, { type: "uiTwo" }]),
      ).pipe(Effect.flip);

      expect(error._tag).toBe("BlockUiInvalid");
      expect(error.issues.map(({ path }) => path)).toEqual([
        ["content", 0],
        ["content", 1],
      ]);
    }),
  );
});

interface RuleCase {
  readonly passes: BlockUiDocument;
  readonly fails: unknown;
  readonly expected: {
    readonly reason: string;
    readonly rule?: string;
    readonly path: ReadonlyArray<string | number>;
    readonly message: string;
  };
}

const ZONE = actions(actionButton("Go", "a0"));

const linkedRowsTable = (kind: string, cell: unknown) =>
  node("uiTable", {
    label: "Rows",
    columns: [
      { key: "title", label: "Title", kind },
      { key: "logs", label: "Logs", kind: "link" },
    ],
    rows: [
      {
        key: "r",
        cells: { title: cell, logs: { label: "Logs", href: "https://example.com/logs" } },
        href: "https://example.com/r",
      },
    ],
  });

const RULE_CASES: { readonly [rule: string]: RuleCase } = {
  BlockUiAnatomy: {
    passes: block(header("Deploy finished")),
    fails: withRoot([header("Deploy"), node("uiFooter", undefined, [line("Updated")])]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiAnatomy",
      path: ["content", 1],
      message: "Blocks go header, body, actions, footer: <Block> can't hold <Footer> here",
    },
  },
  BlockUiContentModel: {
    passes: block(node("uiRow", undefined, [line("Left"), actionButton("Go", "a0")])),
    fails: withRoot([node("uiRow", undefined, [line("a"), line("b"), line("c")])]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiContentModel",
      path: ["content", 0, "content", 2],
      message: "<Row> can't hold <Text> here",
    },
  },
  BlockUiSectionDepth: {
    passes: block(tabs(node("uiSection", { title: "Inside a tab" }, [line("x")]))),
    fails: withRoot([
      node("uiSection", { title: "Outer" }, [
        tabs(node("uiSection", { title: "Inner" }, [line("x")])),
      ]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiSectionDepth",
      path: ["content", 0, "content", 0, "content", 0, "content", 0],
      message: "Sections sit only at block, tab or form level, one deep",
    },
  },
  BlockUiTabsNesting: {
    passes: block(node("uiSection", { title: "S" }, [tabs(line("x"))])),
    fails: withRoot([tabs(node("uiSection", { title: "S" }, [tabs(line("x"))]))]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiTabsNesting",
      path: ["content", 0, "content", 0, "content", 0, "content", 0],
      message: "Tabs cannot be nested",
    },
  },
  BlockUiFormNesting: {
    passes: block(node("uiSection", { title: "S" }, [form("a0", [reasonField()])])),
    fails: withRoot([
      form("a0", [node("uiSection", { title: "S" }, [form("a1", [reasonField("note")])])]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiFormNesting",
      path: ["content", 0, "content", 0, "content", 0],
      message: "Forms cannot be nested",
    },
  },
  BlockUiFormZone: {
    passes: block(form("a0", [reasonField()])),
    fails: withRoot([
      node("uiForm", { action: { ref: "a0" } }, [
        reasonField(),
        actions(submitButton("Send"), copyButton("Copy")),
      ]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiFormZone",
      path: ["content", 0, "content", 1],
      message: "A form ends with one submit button and nothing else",
    },
  },
  BlockUiSubmitPlacement: {
    passes: block(line("x"), form("a0", [reasonField()])),
    fails: withRoot([line("x"), actions(submitButton("Send"))]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiSubmitPlacement",
      path: ["content", 1, "content", 0],
      message: "Submit buttons belong in a form's last row",
    },
  },
  BlockUiFormOnlyField: {
    passes: block(form("a0", [reasonField()])),
    fails: withRoot([reasonField()]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiFormOnlyField",
      path: ["content", 0],
      message: "<TextInput> belongs inside a <Form>",
    },
  },
  BlockUiWideInColumn: {
    passes: block(
      node("uiTable", {
        label: "T",
        columns: [{ key: "t", label: "T", kind: "text" }],
        rows: [],
      }),
    ),
    fails: withRoot([
      node("uiColumns", undefined, [
        node("uiColumn", undefined, [
          node("uiStack", undefined, [node("uiProse", undefined, [paragraph(text("x"))])]),
        ]),
        node("uiColumn", undefined, [line("y")]),
      ]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiWideInColumn",
      path: ["content", 0, "content", 0, "content", 0, "content", 0],
      message: "<Prose> needs the full width; move it out of the <Column>",
    },
  },
  BlockUiStackNesting: {
    passes: block(node("uiStack", undefined, [line("x")])),
    fails: withRoot([node("uiStack", undefined, [node("uiStack", undefined, [line("x")])])]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiStackNesting",
      path: ["content", 0, "content", 0],
      message: "Stacks cannot hold another stack",
    },
  },
  BlockUiCollapsedSectionReachable: {
    passes: block(
      node("uiSection", { handle: "s:more", collapsed: true }, [line("x")]),
      actions(node("uiButton", { buttonType: "toggle", label: "More", section: "s:more" })),
    ),
    fails: withRoot([node("uiSection", { handle: "s:more", collapsed: true }, [line("x")])]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiCollapsedSectionReachable",
      path: ["content", 0],
      message: "A collapsed section needs a title or a toggle button",
    },
  },
  BlockUiToggleTarget: {
    passes: BLOCK_UI_NODE_FIXTURES.sectionAndToggle,
    fails: withRoot([
      line("x"),
      actions(node("uiButton", { buttonType: "toggle", label: "More", section: "s:missing" })),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiToggleTarget",
      path: ["content", 1, "content", 0],
      message: "No section has the handle s:missing",
    },
  },
  BlockUiUniqueLabel: {
    passes: block(line("x"), actions(copyButton("Deploy"), copyButton("Deploy again"))),
    fails: withRoot([line("x"), actions(copyButton("Deploy"), copyButton("deploy​ "))]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiUniqueLabel",
      path: ["content", 1, "content", 1],
      message: '"deploy​ " is used twice in this <Actions>; labels must be unique',
    },
  },
  BlockUiVisibleText: {
    passes: block(
      node("uiItemList", undefined, [
        node("uiItem", undefined, [
          node("uiItemTitle", undefined, [node("uiStatus", { state: "done" })]),
        ]),
      ]),
    ),
    fails: withRoot([
      node("uiItemList", undefined, [
        node("uiItem", undefined, [node("uiItemTitle", undefined, [text("​ㅤ")])]),
      ]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiVisibleText",
      path: ["content", 0, "content", 0, "content", 0],
      message: "Labels need visible text",
    },
  },
  BlockUiTextLength: {
    passes: block(header("\u{1F680}".repeat(80))),
    fails: withRoot([header("x".repeat(81))]),
    expected: {
      reason: "limitExceeded",
      rule: "BlockUiTextLength",
      path: ["content", 0, "content", 0],
      message: "Keep this to 80 characters or fewer",
    },
  },
  BlockUiProseDepth: {
    passes: block(node("uiProse", undefined, [list(leafList())])),
    fails: withRoot([node("uiProse", undefined, [list(list(leafList()))])]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiProseDepth",
      path: ["content", 0, "content", 0, "content", 0, "content", 1, "content", 0, "content", 1],
      message: "Lists nest at most 2 levels",
    },
  },
  BlockUiMarkCombination: {
    passes: block(node("uiText", undefined, [text("Docs", [link("https://example.com")])])),
    fails: withRoot([
      node("uiText", undefined, [text("Docs", [link("https://example.com"), { type: "strike" }])]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiMarkCombination",
      path: ["content", 0, "content", 0],
      message: "Struck text can't be a link",
    },
  },
  BlockUiLinkedHeaderTitle: {
    passes: block(
      node("uiHeader", { href: "https://example.com/pr/1" }, [
        node("uiHeaderTitle", undefined, [text("Pull request #1")]),
      ]),
    ),
    fails: withRoot([
      node("uiHeader", { href: "https://example.com/pr/1" }, [
        node("uiHeaderTitle", undefined, [text("#1", [link("https://example.com/pr/1")])]),
      ]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiLinkedHeaderTitle",
      path: ["content", 0],
      message: "A linked header's title can't hold links",
    },
  },
  BlockUiLinkedItemTitle: {
    passes: block(
      node("uiItemList", undefined, [
        node("uiItem", { href: "https://example.com/1" }, [
          node("uiItemTitle", undefined, [text("Ship it "), node("uiPerson", { name: "Ada" })]),
        ]),
      ]),
    ),
    fails: withRoot([
      node("uiItemList", undefined, [
        node("uiItem", { href: "https://example.com/1" }, [
          node("uiItemTitle", undefined, [text("Ship it", [link("https://example.com/2")])]),
        ]),
      ]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiLinkedItemTitle",
      path: ["content", 0, "content", 0],
      message: "A linked item's title can't hold links",
    },
  },
  BlockUiLinkedRowTitle: {
    passes: block(linkedRowsTable("text", "api")),
    fails: withRoot([linkedRowsTable("link", { label: "Open", href: "https://example.com/open" })]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiLinkedRowTitle",
      path: ["content", 0],
      message: "A linked row's first cell can't hold a link",
    },
  },
  BlockUiDuplicateKey: {
    passes: block(
      node("uiSection", { handle: "s:a", title: "A" }, [line("x")]),
      node("uiSection", { handle: "s:b", title: "B" }, [line("y")]),
    ),
    fails: withRoot([
      node("uiSection", { handle: "s:a", title: "A" }, [line("x")]),
      node("uiSection", { handle: "s:a", title: "B" }, [line("y")]),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiDuplicateKey",
      path: ["content", 1],
      message: "Section handle s:a is used twice",
    },
  },
  BlockUiSharedInputChange: {
    passes: block(
      node("uiToggle", {
        input: "watch",
        label: "Watch",
        scope: "shared",
        onChange: { ref: "a0" },
      }),
    ),
    fails: withRoot([node("uiToggle", { input: "watch", label: "Watch", scope: "shared" })]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiSharedInputChange",
      path: ["content", 0],
      message: "A shared <Toggle> outside a <Form> needs onChange",
    },
  },
  BlockUiAudienceNesting: {
    passes: block(node("uiSection", { title: "A", audience: { kind: "creator" } }, [line("x")])),
    fails: withRoot([
      node("uiSection", { title: "A", audience: { kind: "creator" } }, [
        node("uiStack", { audience: { kind: "roles", roles: ["admin"] } }, [line("x")]),
      ]),
    ]),
    expected: {
      reason: "invalidAttrs",
      rule: "BlockUiAudienceNesting",
      path: ["content", 0, "content", 0, "attrs", "audience"],
      message: "<Stack> sits inside another audience; audiences can't nest",
    },
  },
  BlockUiChoiceResults: {
    passes: BLOCK_UI_NODE_FIXTURES.sharedChoiceGroup,
    fails: withRoot([
      node(
        "uiChoiceGroup",
        { input: "i:v", label: "V", appearance: "list", scope: "viewer", results: "host" },
        [node("uiChoice", { value: "a", label: "A", count: 3 })],
      ),
    ]),
    expected: {
      reason: "invalidContent",
      rule: "BlockUiChoiceResults",
      path: ["content", 0, "content", 0],
      message: "Only integration results carry a count",
    },
  },
  BlockUiLimit: {
    passes: block(
      node(
        "uiMetrics",
        undefined,
        Array.makeBy(6, (index) => node("uiMetric", { label: `M${index}`, value: index })),
      ),
    ),
    fails: withRoot([
      node(
        "uiMetrics",
        undefined,
        Array.makeBy(7, (index) => node("uiMetric", { label: `M${index}`, value: index })),
      ),
    ]),
    expected: {
      reason: "limitExceeded",
      rule: "BlockUiLimit",
      path: ["content", 0],
      message: "Metrics hold at most 6 metrics",
    },
  },
};

describe("block UI rules", () => {
  it.effect.each(Record.toEntries(RULE_CASES))("%s accepts a valid block", ([, { passes }]) =>
    Effect.gen(function* () {
      expect(yield* validateBlockUiDocument(passes)).toEqual(passes);
    }),
  );

  it.effect.each(Record.toEntries(RULE_CASES))(
    "%s rejects a block that breaks it",
    ([, { fails, expected }]) =>
      Effect.gen(function* () {
        expect(yield* invalidIssue(fails)).toEqual({ rule: undefined, ...expected });
      }),
  );

  it.effect.each([
    [
      "a blockquote inside a blockquote",
      node("blockquote", undefined, [node("blockquote", undefined, [paragraph(text("x"))])]),
      "Quotes cannot hold quotes",
    ],
    [
      "a heading inside a list",
      node("bulletList", undefined, [
        node("listItem", undefined, [
          paragraph(text("x")),
          node("heading", { level: 2 }, [text("Heading")]),
        ]),
      ]),
      "Headings and code blocks can't sit in a list or quote",
    ],
    [
      "a code block inside a quote",
      node("blockquote", undefined, [node("codeBlock", undefined, [text("const a = 1;")])]),
      "Headings and code blocks can't sit in a list or quote",
    ],
  ] as const)("BlockUiProseDepth rejects %s", ([, prose, message]) =>
    Effect.gen(function* () {
      expect(yield* invalidIssue(withRoot([node("uiProse", undefined, [prose])]))).toMatchObject({
        rule: "BlockUiProseDepth",
        message,
      });
    }),
  );

  it.effect("rejects a direct button and a maintainers-only button with one label", () =>
    Effect.gen(function* () {
      expect(
        yield* invalidIssue(
          withRoot([
            line("x"),
            actions(
              node("uiButton", { buttonType: "link", label: "Open", href: "https://example.com" }),
              copyButton("Open", { audience: { kind: "roles", roles: ["owner", "admin"] } }),
            ),
          ]),
        ),
      ).toEqual({
        reason: "invalidContent",
        rule: "BlockUiUniqueLabel",
        path: ["content", 1, "content", 1],
        message: '"Open" is used twice in this <Actions>; labels must be unique',
      });
    }),
  );

  it.effect("checks labels across every audience in the action zone", () =>
    Effect.gen(function* () {
      expect(
        yield* invalidIssue(
          withRoot([
            line("x"),
            actions(
              copyButton("Merge", { audience: { kind: "creator" } }),
              copyButton("Merge", { audience: { kind: "roles", roles: ["admin"] } }),
            ),
          ]),
        ),
      ).toMatchObject({
        rule: "BlockUiUniqueLabel",
        path: ["content", 1, "content", 1],
        message: '"Merge" is used twice in this <Actions>; labels must be unique',
      });
    }),
  );

  it.effect("checks the menu label against the zone's buttons", () =>
    Effect.gen(function* () {
      expect(
        yield* invalidIssue(
          withRoot([
            line("x"),
            actions(
              copyButton("More"),
              node("uiMenu", { label: "more" }, [
                node("uiMenuItem", { itemType: "copy", label: "Copy", copy: "x" }),
              ]),
            ),
          ]),
        ),
      ).toMatchObject({ rule: "BlockUiUniqueLabel", path: ["content", 1, "content", 1] });
    }),
  );

  it.effect.each([
    [
      "choices",
      node(
        "uiChoiceGroup",
        { input: "i:v", label: "V", appearance: "list", scope: "viewer", results: "none" },
        [
          node("uiChoice", { value: "a", label: "Yes" }),
          node("uiChoice", { value: "b", label: "YES" }),
        ],
      ),
      "<ChoiceGroup>",
      ["content", 0, "content", 1],
    ],
    [
      "tabs",
      node("uiTabs", undefined, [
        node("uiTab", { label: "Files" }, [line("a")]),
        node("uiTab", { label: "files" }, [line("b")]),
      ]),
      "<Tabs>",
      ["content", 0, "content", 1],
    ],
    [
      "facts",
      node("uiFacts", undefined, [
        node("uiFact", { label: "Owner" }, [text("Ada")]),
        node("uiFact", { label: "Owner" }, [text("Grace")]),
      ]),
      "<Facts>",
      ["content", 0, "content", 1],
    ],
    [
      "metrics",
      node("uiMetrics", undefined, [
        node("uiMetric", { label: "Errors", value: 1 }),
        node("uiMetric", { label: "Errors", value: 2 }),
      ]),
      "<Metrics>",
      ["content", 0, "content", 1],
    ],
    [
      "row buttons",
      node("uiRow", undefined, [line("x"), copyButton("Copy"), copyButton("Copy")]),
      "<Row>",
      ["content", 0, "content", 2],
    ],
  ] as const)("BlockUiUniqueLabel covers %s", ([, group, noun, path]) =>
    Effect.gen(function* () {
      const issue = yield* invalidIssue(withRoot([group]));

      expect(issue).toMatchObject({ rule: "BlockUiUniqueLabel", path });
      expect(issue.message).toContain(`is used twice in this ${noun}`);
    }),
  );

  it.effect("checks menu item labels", () =>
    Effect.gen(function* () {
      expect(
        yield* invalidIssue(
          withRoot([
            actions(
              node("uiMenu", { label: "More" }, [
                node("uiMenuItem", { itemType: "copy", label: "Copy", copy: "x" }),
                node("uiMenuItem", { itemType: "copy", label: "Copy", copy: "y" }),
              ]),
            ),
          ]),
        ),
      ).toMatchObject({
        rule: "BlockUiUniqueLabel",
        path: ["content", 0, "content", 0, "content", 1],
        message: '"Copy" is used twice in this <Menu>; labels must be unique',
      });
    }),
  );

  it.effect.each([
    [
      "a linked person in a linked header title",
      withRoot([
        node("uiHeader", { href: "https://example.com/pr/1" }, [
          node("uiHeaderTitle", undefined, [
            text("Review by "),
            node("uiPerson", { name: "Ada", href: "https://example.com/ada" }),
          ]),
        ]),
      ]),
      "BlockUiLinkedHeaderTitle",
      ["content", 0],
    ],
    [
      "a mention in a linked item title",
      withRoot([
        node("uiItemList", undefined, [
          node("uiItem", { href: "https://example.com/1" }, [
            node("uiItemTitle", undefined, [
              node("mention", {
                id: "member_1",
                text: "Ada",
                itemType: "person",
                emoji: null,
                contextLabel: null,
              }),
            ]),
          ]),
        ]),
      ]),
      "BlockUiLinkedItemTitle",
      ["content", 0, "content", 0],
    ],
    [
      "a linked person in a linked item title",
      withRoot([
        node("uiItemList", undefined, [
          node("uiItem", { href: "https://example.com/1" }, [
            node("uiItemTitle", undefined, [
              node("uiPerson", { name: "Ada", href: "https://example.com/ada" }),
            ]),
          ]),
        ]),
      ]),
      "BlockUiLinkedItemTitle",
      ["content", 0, "content", 0],
    ],
    [
      "a linked person as a linked row's first cell",
      withRoot([linkedRowsTable("person", { name: "Ada", href: "https://example.com/ada" })]),
      "BlockUiLinkedRowTitle",
      ["content", 0],
    ],
  ] as const)("rejects %s", ([, json, rule, path]) =>
    Effect.gen(function* () {
      expect(yield* invalidIssue(json)).toMatchObject({ rule, path });
    }),
  );

  it.effect("accepts links in unlinked titles and in later cells of linked rows", () =>
    Effect.gen(function* () {
      const document = block(
        node("uiItemList", undefined, [
          node("uiItem", undefined, [
            node("uiItemTitle", undefined, [text("Docs", [link("https://example.com/docs")])]),
          ]),
        ]),
        linkedRowsTable("person", { name: "Ada" }),
      );

      expect(yield* validateBlockUiDocument(document)).toEqual(document);
    }),
  );

  it.effect("rejects a submit button in a row inside a form", () =>
    Effect.gen(function* () {
      expect(
        yield* invalidIssue(
          withRoot([
            form("a0", [node("uiRow", undefined, [line("Send it"), submitButton("Now")])]),
          ]),
        ),
      ).toMatchObject({
        rule: "BlockUiSubmitPlacement",
        path: ["content", 0, "content", 0, "content", 1],
      });
    }),
  );

  it.effect("caps footer text and counts graphemes, not code units", () =>
    Effect.gen(function* () {
      expect(
        yield* invalidIssue(
          withRoot([line("x"), node("uiFooter", undefined, [line("y".repeat(121))])]),
        ),
      ).toMatchObject({
        rule: "BlockUiTextLength",
        path: ["content", 1, "content", 0],
        message: "Keep this to 120 characters or fewer",
      });

      const family = "\u{1F468}‍\u{1F469}‍\u{1F467}";
      const document = block(line("x"), node("uiFooter", undefined, [line(family.repeat(120))]));

      expect(yield* validateBlockUiDocument(document)).toEqual(document);
    }),
  );

  it.effect.each([
    ["an empty code block", node("codeBlock", { language: "bash" })],
    ["a whitespace-only code block", node("codeBlock", { language: "bash" }, [text("  \n\t ")])],
  ] as const)("BlockUiVisibleText rejects %s", ([, codeBlock]) =>
    Effect.gen(function* () {
      expect(yield* invalidIssue(withRoot([node("uiProse", undefined, [codeBlock])]))).toEqual({
        reason: "invalidContent",
        rule: "BlockUiVisibleText",
        path: ["content", 0, "content", 0],
        message: "Code blocks need visible text",
      });
    }),
  );

  it.effect("accepts an inline atom as a visible fact value", () =>
    Effect.gen(function* () {
      const document = block(
        node("uiFacts", undefined, [
          node("uiFact", { label: "Owner" }, [node("uiPerson", { name: "Ada" })]),
        ]),
      );

      expect(yield* validateBlockUiDocument(document)).toEqual(document);
    }),
  );

  it.effect("accepts a header-only block and a zone-only block", () =>
    Effect.gen(function* () {
      expect(yield* validateBlockUiDocument(block(header("Done")))).toEqual(block(header("Done")));
      expect(yield* validateBlockUiDocument(block(ZONE))).toEqual(block(ZONE));
    }),
  );
});

const firstAttrsIssue = (json: unknown) =>
  invalidIssue(json).pipe(Effect.map(({ reason, message }) => ({ reason, message })));

const ATTRS_CASES: ReadonlyArray<readonly [string, unknown, string]> = [
  [
    "a destructive action without a confirm",
    withRoot([line("x"), actions(actionButton("Delete", "a0", { intent: "destructive" }))]),
    "Destructive actions need a confirm",
  ],
  [
    "a destructive menu item without a confirm",
    withRoot([
      actions(
        node("uiMenu", { label: "More" }, [
          node("uiMenuItem", {
            itemType: "action",
            label: "Delete",
            action: { ref: "a0" },
            intent: "destructive",
          }),
        ]),
      ),
    ]),
    "Destructive actions need a confirm",
  ],
  [
    "a reserved button icon",
    withRoot([line("x"), actions(actionButton("Close", "a0", { icon: "x" }))]),
    "That icon is reserved for Reintersect's own controls",
  ],
  [
    "an icon on a toned callout",
    withRoot([node("uiCallout", { tone: "danger", icon: "flame" }, [line("x")])]),
    "Only neutral callouts take an icon; toned callouts show their tone's glyph",
  ],
  [
    "an icon on a toned badge",
    withRoot([
      node("uiText", undefined, [node("uiBadge", { label: "p1", tone: "danger", icon: "flame" })]),
    ]),
    "Only neutral badges take an icon; toned badges show their tone's glyph",
  ],
  [
    "a toned icon without a label",
    withRoot([node("uiText", undefined, [node("uiIcon", { name: "flame", tone: "danger" })])]),
    "Toned icons need a label",
  ],
  [
    "a currency metric without a code",
    withRoot([
      node("uiMetrics", undefined, [
        node("uiMetric", { label: "Spend", value: 1, format: "currency" }),
      ]),
    ]),
    "Currency values need a currency code",
  ],
  [
    "a currency code on a plain number",
    withRoot([
      node("uiMetrics", undefined, [
        node("uiMetric", { label: "Spend", value: 1, currency: "USD" }),
      ]),
    ]),
    "Only currency values take a currency code",
  ],
  [
    "a unit on a percent",
    withRoot([
      node("uiMetrics", undefined, [
        node("uiMetric", { label: "Rate", value: 0.1, format: "percent", unit: "pts" }),
      ]),
    ]),
    "Only plain numbers take a unit",
  ],
  [
    "a text metric value",
    withRoot([node("uiMetrics", undefined, [node("uiMetric", { label: "Rate", value: "8%" })])]),
    "Expected",
  ],
  [
    "a progress unit without a max",
    withRoot([node("uiProgress", { value: 3, unit: "jobs" })]),
    "Progress needs a max to show a unit",
  ],
  [
    "a search select value without its label",
    withRoot([
      node("uiSelect", {
        input: "i:p",
        label: "Project",
        scope: "viewer",
        search: { ref: "a0" },
        value: "proj_1",
      }),
    ]),
    "A search select's value needs its selectedLabel",
  ],
  [
    "a selectedLabel on an options select",
    withRoot([
      node("uiSelect", {
        input: "i:p",
        label: "Project",
        scope: "viewer",
        options: [{ value: "a", label: "A" }],
        value: "a",
        selectedLabel: "A",
      }),
    ]),
    "Only search selects take a selectedLabel",
  ],
  [
    "duplicate select option labels",
    withRoot([
      node("uiSelect", {
        input: "i:p",
        label: "Project",
        scope: "viewer",
        options: [
          { value: "a", label: "Alpha" },
          { value: "b", label: "alpha" },
        ],
      }),
    ]),
    "Select option labels must be unique",
  ],
  [
    "duplicate column labels",
    withRoot([
      node("uiTable", {
        label: "T",
        columns: [
          { key: "a", label: "Owner", kind: "text" },
          { key: "b", label: "owner", kind: "text" },
        ],
        rows: [],
      }),
    ]),
    "Column labels must be unique",
  ],
  [
    "a number format on a text column",
    withRoot([
      node("uiTable", {
        label: "T",
        columns: [{ key: "a", label: "A", kind: "text", format: "percent" }],
        rows: [],
      }),
    ]),
    "Only number columns take a number format",
  ],
  [
    "duplicate series names",
    withRoot([
      node("uiChart", {
        kind: "bar",
        title: "C",
        series: [
          { name: "Prod", points: [{ label: "Mon", value: 1 }] },
          { name: "prod", points: [{ label: "Mon", value: 2 }] },
        ],
      }),
    ]),
    "Series names must be unique",
  ],
  [
    "duplicate point labels",
    withRoot([
      node("uiChart", {
        kind: "bar",
        title: "C",
        series: [
          {
            name: "Prod",
            points: [
              { label: "Mon", value: 1 },
              { label: "mon", value: 2 },
            ],
          },
        ],
      }),
    ]),
    "Point labels must be unique",
  ],
  [
    "a donut without a positive total",
    withRoot([
      node("uiChart", {
        kind: "donut",
        title: "C",
        series: [{ name: "Votes", points: [{ label: "Go", value: 0 }] }],
      }),
    ]),
    "Donut charts need a positive total",
  ],
  [
    "an invisible button label",
    withRoot([line("x"), actions(copyButton("ㅤ​"))]),
    "Labels need visible text",
  ],
  [
    "a chip label over 32 graphemes",
    withRoot([node("uiText", undefined, [node("uiBadge", { label: "b".repeat(33) })])]),
    "Keep this to 32 characters or fewer",
  ],
];

describe("block UI attribute rules", () => {
  it.effect.each(ATTRS_CASES)("rejects %s", ([, json, message]) =>
    Effect.gen(function* () {
      const issue = yield* firstAttrsIssue(json);

      expect(issue.reason).toBe("invalidAttrs");
      expect(issue.message).toContain(message);
    }),
  );
});

const nested = (depth: number): BlockUiNode =>
  depth === 1 ? line("deep") : node("uiStack", undefined, [nested(depth - 1)]);

const LIMIT_CASES: ReadonlyArray<
  readonly [string, BlockUiDocument, ReadonlyArray<string | number>, string]
> = [
  [
    "too many nodes",
    block(
      node(
        "uiStack",
        undefined,
        Array.makeBy(250, () => node("uiDivider")),
      ),
    ),
    ["content", 0, "content", 249],
    "Blocks can have at most 250 nodes",
  ],
  [
    "too deep",
    block(nested(15)),
    Array.flatten(Array.makeBy(15, () => ["content", 0])),
    "Blocks can nest at most 14 levels",
  ],
  [
    "too much text in one node",
    block(line("x".repeat(2001))),
    ["content", 0],
    "Text can be at most 2000 characters",
  ],
  [
    "too much prose",
    block(
      node(
        "uiProse",
        undefined,
        Array.makeBy(6, () => node("paragraph", undefined, [text("x".repeat(1800))])),
      ),
    ),
    ["content", 0],
    "Prose can be at most 10000 characters",
  ],
  [
    "too much text overall",
    block(...Array.makeBy(11, () => line("x".repeat(1900)))),
    [],
    "Blocks can hold at most 20000 characters of text",
  ],
  [
    "too many buttons",
    block(actions(...Array.makeBy(6, (index) => copyButton(`B${index}`)))),
    ["content", 0],
    "Actions hold at most 5 buttons",
  ],
  [
    "too many row buttons",
    block(
      node("uiRow", undefined, [line("x"), ...Array.makeBy(4, (index) => copyButton(`B${index}`))]),
    ),
    ["content", 0],
    "Rows hold at most 3 buttons",
  ],
  [
    "too many menu items",
    block(
      actions(
        node(
          "uiMenu",
          { label: "More" },
          Array.makeBy(13, (index) =>
            node("uiMenuItem", { itemType: "copy", label: `M${index}`, copy: "x" }),
          ),
        ),
      ),
    ),
    ["content", 0, "content", 0],
    "Menus hold at most 12 items",
  ],
  [
    "too many choices",
    block(
      node(
        "uiChoiceGroup",
        { input: "i:v", label: "V", appearance: "list", scope: "viewer", results: "none" },
        Array.makeBy(21, (index) => node("uiChoice", { value: `c${index}`, label: `C${index}` })),
      ),
    ),
    ["content", 0],
    "Choice groups hold at most 20 choices",
  ],
  [
    "too many images",
    block(
      ...Array.makeBy(11, (index) =>
        node("uiImage", {
          src: `https://example.com/image${index}.png`,
          decorative: true,
          aspect: "auto",
          size: "thumb",
        }),
      ),
    ),
    ["content", 10],
    "Blocks can show at most 10 images",
  ],
  [
    "one column",
    block(node("uiColumns", undefined, [node("uiColumn", undefined, [line("x")])])),
    ["content", 0],
    "Columns hold 2 to 3 columns",
  ],
  [
    "four columns",
    block(
      node(
        "uiColumns",
        undefined,
        Array.makeBy(4, () => node("uiColumn", undefined, [line("x")])),
      ),
    ),
    ["content", 0],
    "Columns hold 2 to 3 columns",
  ],
  [
    "one tab",
    block(node("uiTabs", undefined, [node("uiTab", { label: "Only" }, [line("x")])])),
    ["content", 0],
    "Tabs hold 2 to 6 tabs",
  ],
  [
    "seven tabs",
    block(
      node(
        "uiTabs",
        undefined,
        Array.makeBy(7, (index) => node("uiTab", { label: `T${index}` }, [line("x")])),
      ),
    ),
    ["content", 0],
    "Tabs hold 2 to 6 tabs",
  ],
  [
    "seven meta items",
    block(
      node(
        "uiMetaList",
        undefined,
        Array.makeBy(7, (index) => node("uiMetaItem", undefined, [text(`m${index}`)])),
      ),
    ),
    ["content", 0],
    "Meta lists hold at most 6 items",
  ],
  [
    "more than 64 KB",
    block(
      ...Array.makeBy(40, () =>
        node("uiTable", {
          label: "T".repeat(200),
          columns: [{ key: "t", label: "T", kind: "text" }],
          rows: Array.makeBy(4, (index) => ({ key: `r${index}`, cells: { t: "y".repeat(450) } })),
        }),
      ),
    ),
    [],
    "Blocks can be at most 65536 bytes",
  ],
];

const deepFormTree = () =>
  block(
    tabs(
      node("uiSection", { title: "Deep" }, [
        node("uiForm", { action: { ref: "a0" } }, [
          node("uiColumns", undefined, [
            node("uiColumn", undefined, [
              node("uiStack", undefined, [
                node("uiItemList", undefined, [
                  node("uiItem", undefined, [
                    node("uiItemLeading", undefined, [node("uiStatus", { state: "running" })]),
                    node("uiItemTitle", undefined, [text("Deep item")]),
                  ]),
                ]),
              ]),
            ]),
            node("uiColumn", undefined, [line("Right")]),
          ]),
          actions(submitButton("Send")),
        ]),
      ]),
    ),
  );

const deepestProse = () =>
  node("uiProse", undefined, [
    node("blockquote", undefined, [
      list(
        node("bulletList", undefined, [
          node("listItem", undefined, [paragraph(text("Deepest"), node("hardBreak"))]),
        ]),
      ),
    ]),
  ]);

const deepestTree = (extraStack: boolean) => {
  const callout = node("uiCallout", undefined, [deepestProse()]);
  const stack = node("uiStack", undefined, [
    extraStack ? node("uiStack", undefined, [callout]) : callout,
  ]);

  return block(tabs(node("uiSection", { title: "Deep" }, [form("a0", [stack])])));
};

const DEEPEST_PATH = [
  ...["content", 0, "content", 0, "content", 0, "content", 0, "content", 0],
  ...["content", 0, "content", 0, "content", 0, "content", 0, "content", 0],
  ...["content", 0, "content", 1, "content", 0, "content", 0, "content", 1],
];

describe("block UI limits", () => {
  it.effect("accepts the deepest tree the anatomy allows", () =>
    Effect.gen(function* () {
      const document = deepestTree(false);

      expect(yield* validateBlockUiDocument(document)).toEqual(document);
    }),
  );

  it.effect("rejects one level deeper with the depth message", () =>
    Effect.gen(function* () {
      expect(yield* invalidIssue(deepestTree(true))).toEqual({
        reason: "limitExceeded",
        rule: "BlockUiLimit",
        path: DEEPEST_PATH,
        message: "Blocks can nest at most 14 levels",
      });
    }),
  );

  it.effect.each(LIMIT_CASES)("rejects %s", ([, json, path, message]) =>
    Effect.gen(function* () {
      expect(yield* invalidIssue(json)).toEqual({
        reason: "limitExceeded",
        rule: "BlockUiLimit",
        path,
        message,
      });
    }),
  );

  it.effect("stops walking pathologically deep input before decoding it", () =>
    Effect.gen(function* () {
      const deep = Array.reduce(Array.range(1, 5000), line("x") as unknown, (child) => ({
        type: "uiStack",
        content: [child],
      }));

      expect(yield* invalidIssue(withRoot([deep]))).toMatchObject({ reason: "limitExceeded" });
    }),
  );

  it.effect("accepts a block right at the limits", () =>
    Effect.gen(function* () {
      const document = block(
        node(
          "uiTabs",
          undefined,
          Array.makeBy(6, (index) => node("uiTab", { label: `Tab ${index}` }, [line("x")])),
        ),
        node(
          "uiColumns",
          undefined,
          Array.makeBy(3, () => node("uiColumn", undefined, [line("x")])),
        ),
        node(
          "uiMetaList",
          undefined,
          Array.makeBy(6, (index) => node("uiMetaItem", undefined, [text(`m${index}`)])),
        ),
        node("uiRow", undefined, [
          line("Row"),
          ...Array.makeBy(3, (index) => copyButton(`Row ${index}`)),
        ]),
        actions(...Array.makeBy(5, (index) => copyButton(`B${index}`))),
      );

      expect(yield* validateBlockUiDocument(document)).toEqual(document);
    }),
  );

  it.effect("accepts every structural level the anatomy allows at once", () =>
    Effect.gen(function* () {
      const document = deepFormTree();

      expect(yield* validateBlockUiDocument(document)).toEqual(document);
    }),
  );
});
