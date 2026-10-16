import type { Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import type { BlockUiDocument, BlockUiNode } from "./types.ts";
import { Array, Either, HashMap, Option, Record } from "effect";
import { describe, expect, it } from "vitest";
import { BLOCK_UI_NODE_FIXTURES, fuzzBlocks } from "./__fixtures__";
import { blockUiContentModel } from "./contentMatch.ts";
import { BLOCK_UI_EXCLUSIVE_MARKS, BLOCK_UI_NODE_SHAPES } from "./contentModel.ts";
import { blockUiNodeIssues } from "./issues.ts";
import { blockUiSchema } from "./schema.ts";
import { blockUiStructureIssues } from "./structure.ts";

const SEEDS = 150;
const TIMEOUT = 120_000;

const editorShape = (schema: ProseMirrorSchema) =>
  Record.map(schema.nodes, (type) => ({
    content: type.spec.content,
    group: type.spec.group,
    inline: type.isInline,
    textblock: type.isTextblock,
    marks: type.markSet === null,
  }));

const portableShape = () =>
  Record.fromEntries(
    Array.map(BLOCK_UI_NODE_SHAPES, ([name, shape]) => {
      const type = HashMap.unsafeGet(blockUiContentModel(), name);

      return [
        name,
        {
          content: shape.content,
          group: shape.group,
          inline: type.inline,
          textblock: type.textblock,
          marks: type.marks,
        },
      ] as const;
    }),
  );

const nodesOf = (node: BlockUiNode): ReadonlyArray<BlockUiNode> => [
  node,
  ...Array.flatMap(node.content ?? [], nodesOf),
];

const mutate = (document: BlockUiDocument, seed: number): BlockUiDocument => {
  const copy: BlockUiDocument = structuredClone(document);
  const nodes = nodesOf(copy);
  const target = nodes[seed % nodes.length];
  const content = target.content === undefined ? [] : [...target.content];
  const donor = nodes[(seed * 7) % nodes.length];
  const mutated = [
    [...content, ...content.slice(0, 1)],
    Array.reverse(content),
    content.slice(1),
    [structuredClone(donor), ...content],
  ][seed % 4];

  Object.assign(target, { content: mutated });
  return copy;
};

const corpus = () => {
  const documents = [
    ...Object.values(BLOCK_UI_NODE_FIXTURES),
    ...Array.map(fuzzBlocks({ seed: 0, count: SEEDS, mode: "realistic" }), (b) => b.document),
    ...Array.map(fuzzBlocks({ seed: 0, count: SEEDS, mode: "chaos" }), (b) => b.document),
  ];

  return [
    ...documents,
    ...Array.flatMap(documents, (document, index) =>
      Array.makeBy(3, (offset) => mutate(document, index * 13 + offset + 1)),
    ),
  ];
};

const editorAccepts = (document: BlockUiDocument) =>
  Either.isRight(Either.try(() => blockUiSchema().nodeFromJSON(document).check()));

describe("blockUiContentModel", () => {
  it("describes the same nodes as the editor schema", () => {
    expect(portableShape()).toEqual(editorShape(blockUiSchema()));
  });

  it("excludes the same marks as the editor schema", () => {
    const exclusive = Array.filter(
      Object.entries(blockUiSchema().marks),
      ([, type]) => type.spec.excludes === "_",
    ).map(([name]) => name);

    expect(exclusive).toEqual([...BLOCK_UI_EXCLUSIVE_MARKS]);
  });

  it(
    "accepts exactly the trees the editor schema accepts",
    () => {
      const disagreements = Array.filterMap(corpus(), (document) =>
        Array.isEmptyReadonlyArray(blockUiNodeIssues(document, { stored: true })) &&
        Array.isEmptyReadonlyArray(blockUiStructureIssues(document)) !== editorAccepts(document)
          ? Option.some(document)
          : Option.none(),
      );

      expect(disagreements).toEqual([]);
    },
    TIMEOUT,
  );
});
