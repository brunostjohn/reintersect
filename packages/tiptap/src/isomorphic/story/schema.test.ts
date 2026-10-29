// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "@effect/vitest";
import {
  Editor,
  getAttributesFromExtensions,
  getSchema,
  getSplittedAttributes,
  type JSONContent,
  resolveExtensions,
} from "@tiptap/core";
import { generateUniqueIds } from "@tiptap/extension-unique-id";
import { Node } from "@tiptap/pm/model";
import { Array, Effect, Either, pipe, Schema } from "effect";
import { documentNode, paragraphNode, textNode } from "#isomorphic/contentBuilders.ts";
import { getBaseExtensions } from "#isomorphic/extensions.ts";
import { validateTiptapDocument } from "#isomorphic/validators.ts";
import {
  GateMarkAttrsSchema,
  HiddenAnchorAttrsSchema,
  MessageRunAttrsSchema,
  PrivateSectionAttrsSchema,
  STORY_BLOCK_ID_ATTR,
  STORY_GATE_MARK,
  STORY_ID_NODE_TYPES,
  STORY_NODE,
  STORY_NODE_TYPES,
  StoryAgentPromptAttrsSchema,
  StoryChartAttrsSchema,
  StoryLiveAttrsSchema,
  StoryNodeJsonSchema,
  StoryPassageAnchorSchema,
  StoryRegionAttrsSchema,
  StoryTitleAttrsSchema,
} from "./attrs.ts";

const extensions = getBaseExtensions({ type: "story" });
const schema = getSchema(extensions);

const ANCHOR_ID = "abcdefghijklmnopqrstuv";
const OTHER_ANCHOR_ID = "ABCDEFGHIJKLMNOPQRSTUV";
const CIRCLE_GATE = "circle:team1";
const PAIR_GATE = "pair:alice:bob";

const CHART = {
  kind: "bar",
  title: "Signups",
  series: [{ name: "Week", points: [{ label: "Mon", value: 3 }] }],
};

const title = (text = "Mobile app", emoji: string | null = "📱"): JSONContent => ({
  type: STORY_NODE.title,
  attrs: { emoji },
  content: text ? [textNode(text)] : [],
});

const storyDocument = (...content: JSONContent[]) => documentNode([title(), ...content]);

const privateSection = (...content: JSONContent[]): JSONContent => ({
  type: STORY_NODE.privateSection,
  attrs: { blockId: null, gate: CIRCLE_GATE },
  content,
});

const hiddenBlock = (id = ANCHOR_ID): JSONContent => ({
  type: STORY_NODE.hiddenBlock,
  attrs: { id },
});

const hiddenInline = (id = ANCHOR_ID): JSONContent => ({
  type: STORY_NODE.hiddenInline,
  attrs: { id },
});

const region = (kind: string): JSONContent => ({
  type: STORY_NODE.region,
  attrs: { blockId: null, kind },
});

const messageRun = (messageIds: ReadonlyArray<string> = ["message1"]): JSONContent => ({
  type: STORY_NODE.messageRun,
  attrs: { blockId: null, source: { kind: "circle", teamId: "team1" }, messageIds },
});

const gateMark = (gate = CIRCLE_GATE) => ({ type: STORY_GATE_MARK, attrs: { gate } });

const bulletList = (...items: JSONContent[][]): JSONContent => ({
  type: "bulletList",
  content: items.map((content) => ({ type: "listItem", content })),
});

const table: JSONContent = {
  type: "table",
  content: [
    {
      type: "tableRow",
      content: [
        { type: "tableHeader", content: [paragraphNode([textNode("Metric")])] },
        { type: "tableCell", content: [paragraphNode([textNode("10")])] },
      ],
    },
  ],
};

const quote: JSONContent = {
  type: "quote",
  attrs: { source: { kind: "post", id: "post1" }, anchor: null },
  content: [paragraphNode([textNode("Quoted")])],
};

const checks = (document: JSONContent) => Either.try(() => Node.fromJSON(schema, document).check());

const decodes = (target: Schema.Schema.AnyNoContext, input: unknown) =>
  Either.isRight(Schema.decodeUnknownEither(target)(input));

const collectNodes = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], collectNodes),
];

const blockIdsOf = (nodes: ReadonlyArray<JSONContent>, type: string) =>
  pipe(
    nodes,
    Array.filter((node) => node.type === type),
    Array.map((node) => node.attrs?.[STORY_BLOCK_ID_ATTR]),
  );

const MEDIA_NODES: ReadonlyArray<JSONContent> = [
  { type: "image", attrs: { id: "asset1", src: "https://example.com/a.png" } },
  { type: "file", attrs: { id: "asset2", title: "Spec.pdf", size: 10, type: "application/pdf" } },
  {
    type: "video",
    attrs: {
      id: "asset3",
      title: "Demo",
      size: 10,
      type: "video/mp4",
      durationMs: 1000,
      aspectRatio: "16:9",
    },
  },
];

const makeEditor = (content: JSONContent) => {
  const editor = new Editor({ element: document.createElement("div"), extensions, content });

  editors.push(editor);

  return editor;
};

const editors: Editor[] = [];

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

describe("story schema", () => {
  it("builds with the permissive story document expression", () => {
    expect(schema.topNodeType.name).toBe("doc");
    expect(schema.topNodeType.spec.content).toBe("storyTitle (block | storyTop)*");
    expect(Array.filter(STORY_NODE_TYPES, (name) => schema.nodes[name] === undefined)).toEqual([]);
    expect(schema.marks[STORY_GATE_MARK]?.spec).toMatchObject({
      excludes: STORY_GATE_MARK,
      inclusive: true,
    });
  });

  it("turns off undo, redo and the trailing paragraph for collaborative views", () => {
    const names = resolveExtensions(extensions).map((extension) => extension.name);

    expect(names).not.toContain("undoRedo");
    expect(names).not.toContain("trailingNode");
    expect(names.filter((name) => name === "doc")).toEqual(["doc"]);
  });

  it("declares every story node with the specified shape", () => {
    const hiddenInlineType = schema.nodes[STORY_NODE.hiddenInline];

    expect(schema.nodes[STORY_NODE.title].spec).toMatchObject({ content: "text*", marks: "" });
    expect(schema.nodes[STORY_NODE.title].spec.group).toBeUndefined();
    expect(schema.nodes[STORY_NODE.region].spec).toMatchObject({
      group: "storyTop",
      atom: true,
      selectable: false,
      draggable: false,
    });
    expect(schema.nodes[STORY_NODE.privateSection].spec).toMatchObject({
      group: "storyTop",
      content: "block+",
      isolating: true,
      defining: true,
    });
    expect(schema.nodes[STORY_NODE.hiddenBlock].spec).toMatchObject({
      group: "storyTop",
      atom: true,
      selectable: false,
      draggable: false,
    });
    expect(hiddenInlineType.spec).toMatchObject({
      group: "inline",
      inline: true,
      atom: true,
      marks: "",
      selectable: false,
    });
    expect(hiddenInlineType.spec.leafText?.(hiddenInlineType.create())).toBe("");
    expect(schema.nodes[STORY_NODE.agentPrompt].spec).toMatchObject({
      group: "block",
      content: "(text | mention | externalReference)*",
      marks: "",
      isolating: true,
    });
    expect(
      Array.map([STORY_NODE.live, STORY_NODE.messageRun, STORY_NODE.chart], (name) => ({
        name,
        group: schema.nodes[name].spec.group,
        atom: schema.nodes[name].spec.atom,
      })),
    ).toEqual([
      { name: STORY_NODE.live, group: "block", atom: true },
      { name: STORY_NODE.messageRun, group: "block", atom: true },
      { name: STORY_NODE.chart, group: "block", atom: true },
    ]);
  });

  it("builds every story node and the gate mark from defaults alone", () => {
    expect(
      Array.filter(STORY_NODE_TYPES, (name) =>
        Either.isLeft(Either.try(() => schema.nodes[name].create())),
      ),
    ).toEqual([]);
    expect(schema.mark(STORY_GATE_MARK).attrs).toEqual({ gate: null });
    expect(schema.nodes[STORY_NODE.hiddenBlock].create().attrs).toEqual({ id: null });
    expect(schema.nodes[STORY_NODE.agentPrompt].create().attrs).toEqual({
      blockId: null,
      runId: null,
      askedByMemberId: null,
      state: "draft",
    });
    expect(schema.nodes[STORY_NODE.messageRun].create().attrs).toEqual({
      blockId: null,
      source: null,
      messageIds: [],
    });
    expect(schema.nodes[STORY_NODE.chart].create().attrs).toEqual({
      blockId: null,
      chart: null,
      sources: [],
    });
  });

  it("leaves out polls, agent blocks, integration blocks, video moments and decision details", () => {
    expect(
      Array.filter(
        ["poll", "agentBlock", "integrationBlock", "videoMoment", "details"],
        (name) => schema.nodes[name] !== undefined,
      ),
    ).toEqual([]);
  });

  it("puts a blockId on every listed type and keeps it off the title and anchors", () => {
    expect(STORY_BLOCK_ID_ATTR).toBe("blockId");
    expect(
      Array.filter(
        STORY_ID_NODE_TYPES,
        (name) => !(STORY_BLOCK_ID_ATTR in (schema.nodes[name]?.spec.attrs ?? {})),
      ),
    ).toEqual([]);
    expect(
      Array.intersection(STORY_ID_NODE_TYPES, [
        STORY_NODE.title,
        STORY_NODE.hiddenBlock,
        STORY_NODE.hiddenInline,
      ]),
    ).toEqual([]);
  });

  it("gives hidden anchors only their own id and no blockId", () => {
    expect(
      Array.map([STORY_NODE.hiddenBlock, STORY_NODE.hiddenInline], (name) =>
        Object.keys(schema.nodes[name].spec.attrs ?? {}),
      ),
    ).toEqual([["id"], ["id"]]);
  });

  it("drops block ids on split but keeps the gate of a split private section", () => {
    const attributes = getAttributesFromExtensions(resolveExtensions(extensions));

    expect(getSplittedAttributes(attributes, "paragraph", { blockId: "block1" })).toEqual({});
    expect(
      getSplittedAttributes(attributes, STORY_NODE.privateSection, {
        blockId: "block1",
        gate: CIRCLE_GATE,
      }),
    ).toEqual({ gate: CIRCLE_GATE });
  });
});

describe("story content rules", () => {
  it.each([
    ["a private section", privateSection(paragraphNode([textNode("Nested")]))],
    ["a region marker", region("now")],
    ["a hidden block", hiddenBlock()],
    ["a title", title()],
  ])("keeps %s out of a private section", (_label, child) => {
    expect(Either.isLeft(checks(storyDocument(privateSection(child))))).toBe(true);
  });

  it("lets a private section hold paragraphs, lists, tables, quotes and message runs", () => {
    const section = privateSection(
      paragraphNode([textNode("Private")]),
      bulletList([paragraphNode([textNode("One")])]),
      table,
      quote,
      messageRun(),
    );

    expect(Either.isRight(checks(storyDocument(section)))).toBe(true);
  });

  it("accepts region markers, hidden blocks and private sections at the top level in any order", () => {
    const document = storyDocument(
      hiddenBlock(),
      region("history"),
      paragraphNode([textNode("Body")]),
      privateSection(paragraphNode([textNode("Gated")])),
      region("now"),
    );

    expect(Either.isRight(checks(document))).toBe(true);
  });

  it("requires the title first", () => {
    expect(Either.isLeft(checks(documentNode([paragraphNode([textNode("No title")])])))).toBe(true);
  });

  it("accepts a hidden inline anchor inside a paragraph", () => {
    const paragraph = paragraphNode([textNode("We "), hiddenInline(), textNode(" shipped")]);

    expect(Either.isRight(checks(storyDocument(paragraph)))).toBe(true);
  });

  it("rejects a hidden block inside a list item", () => {
    const list = bulletList([paragraphNode([textNode("One")]), hiddenBlock()]);

    expect(Either.isLeft(checks(storyDocument(list)))).toBe(true);
  });

  it("keeps marks out of the title", () => {
    const gatedTitle: JSONContent = {
      type: STORY_NODE.title,
      attrs: { emoji: null },
      content: [textNode("Secret", [gateMark()])],
    };

    expect(Either.isLeft(checks(documentNode([gatedTitle])))).toBe(true);
  });

  it("excludes a second gate mark on the same text", () => {
    const marks = schema
      .mark(STORY_GATE_MARK, { gate: PAIR_GATE })
      .addToSet([schema.mark(STORY_GATE_MARK, { gate: CIRCLE_GATE })]);
    const doubleGated = paragraphNode([textNode("Both", [gateMark(), gateMark(PAIR_GATE)])]);

    expect(marks.map((mark) => mark.attrs.gate)).toEqual([PAIR_GATE]);
    expect(Either.isLeft(checks(storyDocument(doubleGated)))).toBe(true);
  });
});

describe("story block ids", () => {
  it("assigns an id to every listed block type without an editor", () => {
    const document = storyDocument(
      region("now"),
      { type: "heading", attrs: { level: 2 }, content: [textNode("Heading")] },
      bulletList([paragraphNode([textNode("Bullet")])]),
      { type: "orderedList", content: [{ type: "listItem", content: [paragraphNode()] }] },
      { type: "blockquote", content: [paragraphNode([textNode("Blockquote")])] },
      { type: "codeBlock", content: [textNode("const a = 1;")] },
      { type: "horizontalRule" },
      table,
      quote,
      {
        type: "referenceBlock",
        attrs: { provider: "web", identifier: null, url: "https://example.com", title: null },
      },
      privateSection(paragraphNode([textNode("We "), hiddenInline(), textNode(" shipped")])),
      hiddenBlock(),
      { type: STORY_NODE.agentPrompt, content: [textNode("Summarize")] },
      { type: STORY_NODE.live, attrs: { kind: "decisions" } },
      messageRun(),
      { type: STORY_NODE.chart, attrs: { chart: CHART, sources: [] } },
      ...MEDIA_NODES,
    );
    const nodes = collectNodes(generateUniqueIds(document, extensions));
    const blockIds = Array.flatMap(STORY_ID_NODE_TYPES, (type) => blockIdsOf(nodes, type));

    expect(
      Array.filter(STORY_ID_NODE_TYPES, (type) => {
        const ids = blockIdsOf(nodes, type);

        return ids.length === 0 || ids.some((id) => typeof id !== "string");
      }),
    ).toEqual([]);
    expect(nodes.find((node) => node.type === STORY_NODE.title)?.attrs).toEqual({ emoji: "📱" });
    expect(Array.dedupe(blockIds)).toHaveLength(blockIds.length);
  });

  it("media blocks get a blockId and keep their asset id", () => {
    const nodes = collectNodes(generateUniqueIds(storyDocument(...MEDIA_NODES), extensions));

    expect(
      pipe(
        nodes,
        Array.filter((node) => ["image", "file", "video"].includes(node.type ?? "")),
        Array.map((node) => ({
          type: node.type,
          id: node.attrs?.id,
          hasBlockId: typeof node.attrs?.[STORY_BLOCK_ID_ATTR] === "string",
        })),
      ),
    ).toEqual([
      { type: "image", id: "asset1", hasBlockId: true },
      { type: "file", id: "asset2", hasBlockId: true },
      { type: "video", id: "asset3", hasBlockId: true },
    ]);
  });

  it("hiddenBlock has no blockId", () => {
    const nodes = collectNodes(
      generateUniqueIds(
        storyDocument(hiddenBlock(), paragraphNode([textNode("We "), hiddenInline()])),
        extensions,
      ),
    );

    expect(
      pipe(
        nodes,
        Array.filter(
          (node) => node.type === STORY_NODE.hiddenBlock || node.type === STORY_NODE.hiddenInline,
        ),
        Array.map((node) => node.attrs),
      ),
    ).toEqual([{ id: ANCHOR_ID }, { id: ANCHOR_ID }]);
  });

  it("gives the second half of a split paragraph a fresh id in a live editor", () => {
    const editor = makeEditor(storyDocument(paragraphNode([textNode("Hello world")])));

    editor.chain().setTextSelection(18).splitBlock().run();

    const paragraphIds = blockIdsOf(collectNodes(editor.getJSON()), "paragraph");

    expect(paragraphIds).toHaveLength(2);
    expect(paragraphIds.every((id) => typeof id === "string")).toBe(true);
    expect(Array.dedupe(paragraphIds)).toHaveLength(2);
  });
});

describe("story editor", () => {
  it.each([
    ["a hidden block", hiddenBlock()],
    ["a region marker", region("history")],
  ])("keeps a view that ends in %s unchanged after an edit", (_label, last) => {
    const editor = makeEditor(storyDocument(paragraphNode([textNode("Body")]), last));

    editor.chain().setTextSelection(2).insertContent("New ").run();

    expect(Array.map(editor.getJSON().content ?? [], (node) => node.type)).toEqual([
      STORY_NODE.title,
      "paragraph",
      last.type,
    ]);
  });
});

describe("story attrs schemas", () => {
  it.each([
    ["a malformed gate", PrivateSectionAttrsSchema, { blockId: null, gate: "team1" }],
    [
      "a pair gate out of order",
      PrivateSectionAttrsSchema,
      { blockId: null, gate: "pair:bob:alice" },
    ],
    ["a missing gate", GateMarkAttrsSchema, { gate: null }],
    ["six message ids", MessageRunAttrsSchema, messageRun(["a", "b", "c", "d", "e", "f"]).attrs],
    ["no message ids", MessageRunAttrsSchema, messageRun([]).attrs],
    [
      "a one-person dm source",
      MessageRunAttrsSchema,
      { blockId: null, source: { kind: "dm", memberIds: ["alice"] }, messageIds: ["m1"] },
    ],
    ["a hidden id with spaces", HiddenAnchorAttrsSchema, { id: "abcdefghij klmnopqrstu" }],
    ["a short hidden id", HiddenAnchorAttrsSchema, { id: "abc" }],
    ["an unknown region", StoryRegionAttrsSchema, { blockId: null, kind: "later" }],
    ["an unknown live kind", StoryLiveAttrsSchema, { blockId: null, kind: "everything" }],
    [
      "an unknown prompt state",
      StoryAgentPromptAttrsSchema,
      { blockId: null, runId: null, askedByMemberId: null, state: "running" },
    ],
    [
      "a malformed chart",
      StoryChartAttrsSchema,
      { blockId: null, chart: { kind: "pie" }, sources: [] },
    ],
    [
      "nine chart sources",
      StoryChartAttrsSchema,
      {
        blockId: null,
        chart: CHART,
        sources: Array.replicate({ kind: "chat_message", ref: "message1", quote: null }, 9),
      },
    ],
    ["a numeric emoji", StoryTitleAttrsSchema, { emoji: 1 }],
    [
      "a passage anchor without a block",
      StoryPassageAnchorSchema,
      { exact: "x", prefix: "", suffix: "", start: 0 },
    ],
  ])("rejects %s", (_label, target, input) => {
    expect(decodes(target, input)).toBe(false);
  });

  it.each([
    ["a circle gate", PrivateSectionAttrsSchema, { blockId: "block1", gate: CIRCLE_GATE }],
    ["a pair gate", GateMarkAttrsSchema, { gate: PAIR_GATE }],
    ["five message ids", MessageRunAttrsSchema, messageRun(["a", "b", "c", "d", "e"]).attrs],
    [
      "a dm source",
      MessageRunAttrsSchema,
      { blockId: null, source: { kind: "dm", memberIds: ["alice", "bob"] }, messageIds: ["m1"] },
    ],
    [
      "an agent chat source",
      MessageRunAttrsSchema,
      { blockId: null, source: { kind: "agentChat", conversationId: "chat1" }, messageIds: ["m1"] },
    ],
    ["a hidden id", HiddenAnchorAttrsSchema, { id: ANCHOR_ID }],
    ["a region", StoryRegionAttrsSchema, { blockId: null, kind: "history" }],
    ["a live block", StoryLiveAttrsSchema, { blockId: null, kind: "settled" }],
    [
      "an asked prompt",
      StoryAgentPromptAttrsSchema,
      { blockId: "block1", runId: "run1", askedByMemberId: "alice", state: "asked" },
    ],
    [
      "a cited chart",
      StoryChartAttrsSchema,
      {
        blockId: null,
        chart: CHART,
        sources: [{ kind: "dm_message", ref: "message1", quote: null, gate: PAIR_GATE }],
      },
    ],
    ["a title without an emoji", StoryTitleAttrsSchema, { emoji: null }],
    [
      "a passage anchor",
      StoryPassageAnchorSchema,
      { blockId: "block1", exact: "shipped", prefix: "We ", suffix: "", start: 3 },
    ],
  ])("accepts %s", (_label, target, input) => {
    expect(decodes(target, input)).toBe(true);
  });
});

describe("story node JSON", () => {
  it("round-trips a story document with nested attrs, marks and anchors exactly", () => {
    const json = storyDocument(
      privateSection(paragraphNode([textNode("We "), hiddenInline(), textNode("x", [gateMark()])])),
      hiddenBlock(),
      messageRun(),
    );

    expect(Schema.decodeUnknownEither(StoryNodeJsonSchema)(json)).toStrictEqual(Either.right(json));
  });

  it.each([
    ["a node without a type", { content: [] }],
    ["non-string text", { type: "text", text: 4 }],
    ["a non-JSON attr value", { type: "paragraph", attrs: { at: Number.NaN } }],
    ["an undefined attr value", { type: "paragraph", attrs: { at: undefined } }],
    ["a mark without a type", { type: "paragraph", content: [{ type: "text", marks: [{}] }] }],
  ])("rejects %s", (_label, input) => {
    expect(decodes(StoryNodeJsonSchema, input)).toBe(false);
  });
});

describe("story document validation", () => {
  it.effect("accepts a story with gated sections, anchors and story blocks", () =>
    validateTiptapDocument({
      type: "story",
      document: storyDocument(
        paragraphNode([textNode("Public "), textNode("private", [gateMark()])]),
        privateSection(paragraphNode([textNode("Gated")])),
        hiddenBlock(OTHER_ANCHOR_ID),
        region("now"),
        { type: STORY_NODE.live, attrs: { blockId: null, kind: "people" } },
        messageRun(),
      ),
    }),
  );

  it.effect("reports malformed story attrs and gate marks with their paths", () =>
    Effect.gen(function* () {
      const section = yield* validateTiptapDocument({
        type: "story",
        document: storyDocument({
          type: STORY_NODE.privateSection,
          attrs: { blockId: null, gate: "nope" },
          content: [paragraphNode([textNode("x")])],
        }),
      }).pipe(Effect.either);
      const mark = yield* validateTiptapDocument({
        type: "story",
        document: storyDocument(paragraphNode([textNode("x", [gateMark("nope")])])),
      }).pipe(Effect.either);
      const anchor = yield* validateTiptapDocument({
        type: "story",
        document: storyDocument(hiddenBlock("not an anchor")),
      }).pipe(Effect.either);

      expect(Either.isLeft(section)).toBe(true);
      if (Either.isLeft(section)) expect(String(section.left)).toContain('["content"][1]["attrs"]');
      expect(Either.isLeft(mark)).toBe(true);
      if (Either.isLeft(mark)) expect(String(mark.left)).toContain('["marks"][0]["attrs"]');
      expect(Either.isLeft(anchor)).toBe(true);
    }),
  );

  it.effect("still accepts a legacy decision document whose provenance has no gate", () =>
    validateTiptapDocument({
      type: "decisions",
      document: documentNode([
        paragraphNode([
          textNode("We ship Friday", [
            {
              type: "provenance",
              attrs: { sources: [{ kind: "post", ref: "post1", quote: "Ship Friday" }] },
            },
          ]),
        ]),
      ]),
    }),
  );
});
