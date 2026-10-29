import type { Node } from "@tiptap/pm/model";
import { StoryGateSchema } from "@reintersect/effect/schema";
import {
  STORY_ANCHOR_ID_ATTR,
  STORY_BLOCK_ID_ATTR,
  STORY_NODE,
  type StoryMarkJson,
  type StoryNodeJson,
} from "@reintersect/tiptap/isomorphic/story/attrs";
import { canJoin, Transform } from "@tiptap/pm/transform";
import { Array, Either, Equivalence, FastCheck, Match, Option, pipe, Schema } from "effect";
import { ANCHOR_ID_LENGTH } from "#constants";
import {
  BOLD,
  bulletList,
  gateMark,
  listItem,
  paragraph,
  privateSection,
  storyDocJson,
  storyTestSchema,
  text,
} from "#testing/index";
import { collectAnchors } from "./anchors.ts";
import { isAnchorNode, stableKey } from "./tokens.ts";

interface HeadingOptions {
  readonly blockId: string | null;
  readonly level: number;
}

interface LocatedBlock {
  readonly node: Node;
  readonly pos: number;
  readonly parent: Node;
  readonly parentStart: number;
}

type NodeBuilder = (path: string) => StoryNodeJson;

type ContentBuilder = (path: string) => ReadonlyArray<StoryNodeJson>;

const schema = storyTestSchema();

const CIRCLE_GATE = Schema.decodeSync(StoryGateSchema)("circle:team1");

const ITALIC: StoryMarkJson = { type: "italic" };

const STRIKE: StoryMarkJson = { type: "strike" };

const CODE: StoryMarkJson = { type: "code" };

const LINK: StoryMarkJson = { type: "link", attrs: { href: "https://example.com" } };

const GATE = gateMark(CIRCLE_GATE);

const CHARACTERS = ["a", "b", "c", " ", "é", "😀", "\uE000"];

export const anchorIdFor = (path: string) => `k${path}`.padEnd(ANCHOR_ID_LENGTH, "x");

export const hiddenInline = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenInline,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

export const hiddenBlock = (id: string): StoryNodeJson => ({
  type: STORY_NODE.hiddenBlock,
  attrs: { [STORY_ANCHOR_ID_ATTR]: id },
});

export const heading = (
  { blockId, level }: HeadingOptions,
  ...content: ReadonlyArray<StoryNodeJson>
): StoryNodeJson => ({ type: "heading", attrs: { blockId, level }, content });

const blockquote = (blockId: string, ...content: ReadonlyArray<StoryNodeJson>): StoryNodeJson => ({
  type: "blockquote",
  attrs: { blockId },
  content,
});

const orderedList = (blockId: string, ...items: ReadonlyArray<StoryNodeJson>): StoryNodeJson => ({
  type: "orderedList",
  attrs: { blockId },
  content: items,
});

const codeBlock = (blockId: string, value: string): StoryNodeJson => ({
  type: "codeBlock",
  attrs: { blockId, language: "typescript" },
  content: value === "" ? [] : [text(value)],
});

const mention = (id: string, marks: ReadonlyArray<StoryMarkJson>): StoryNodeJson => ({
  type: "mention",
  attrs: { id, text: id },
  marks,
});

const blockIdFor = (path: string) => `b${path}`;

const textArbitrary = FastCheck.array(FastCheck.constantFrom(...CHARACTERS), {
  minLength: 1,
  maxLength: 5,
}).map((characters) => characters.join(""));

const markSetArbitrary = FastCheck.oneof(
  { arbitrary: FastCheck.subarray([BOLD, ITALIC, STRIKE, LINK, GATE]), weight: 4 },
  { arbitrary: FastCheck.constant([CODE]), weight: 1 },
);

const inlineArbitrary = FastCheck.oneof(
  {
    arbitrary: FastCheck.tuple(textArbitrary, markSetArbitrary).map(
      ([value, marks]): NodeBuilder =>
        () =>
          text(value, ...marks),
    ),
    weight: 6,
  },
  {
    arbitrary: FastCheck.constant<NodeBuilder>((path) => hiddenInline(anchorIdFor(path))),
    weight: 2,
  },
  { arbitrary: FastCheck.constant<NodeBuilder>(() => ({ type: "hardBreak" })), weight: 1 },
  {
    arbitrary: FastCheck.tuple(FastCheck.constantFrom("ana", "ben"), markSetArbitrary).map(
      ([id, marks]): NodeBuilder =>
        () =>
          mention(id, marks),
    ),
    weight: 1,
  },
);

const inlineContentArbitrary = FastCheck.array(inlineArbitrary, { maxLength: 5 }).map(
  (items): ContentBuilder =>
    (path) =>
      Array.map(items, (item, index) => item(`${path}_${index}`)),
);

const paragraphArbitrary = inlineContentArbitrary.map(
  (content): NodeBuilder =>
    (path) =>
      paragraph(blockIdFor(path), ...content(path)),
);

const children = (builders: ReadonlyArray<NodeBuilder>, path: string) =>
  Array.map(builders, (builder, index) => builder(`${path}_${index}`));

const blockArbitrary = FastCheck.oneof(
  { arbitrary: paragraphArbitrary, weight: 5 },
  {
    arbitrary: FastCheck.tuple(FastCheck.constantFrom(1, 2, 3), inlineContentArbitrary).map(
      ([level, content]): NodeBuilder =>
        (path) =>
          heading({ blockId: blockIdFor(path), level }, ...content(path)),
    ),
    weight: 2,
  },
  {
    arbitrary: FastCheck.option(textArbitrary, { nil: "" }).map(
      (value): NodeBuilder =>
        (path) =>
          codeBlock(blockIdFor(path), value),
    ),
    weight: 1,
  },
  {
    arbitrary: FastCheck.constant<NodeBuilder>((path) => ({
      type: "horizontalRule",
      attrs: { blockId: blockIdFor(path) },
    })),
    weight: 1,
  },
  {
    arbitrary: FastCheck.tuple(
      FastCheck.boolean(),
      FastCheck.array(paragraphArbitrary, { minLength: 1, maxLength: 3 }),
    ).map(
      ([ordered, items]): NodeBuilder =>
        (path) => {
          const listItems = Array.map(items, (item, index) =>
            listItem(blockIdFor(`${path}_${index}`), item(`${path}_${index}_0`)),
          );

          return ordered
            ? orderedList(blockIdFor(path), ...listItems)
            : bulletList(blockIdFor(path), ...listItems);
        },
    ),
    weight: 2,
  },
  {
    arbitrary: FastCheck.array(paragraphArbitrary, { minLength: 1, maxLength: 2 }).map(
      (paragraphs): NodeBuilder =>
        (path) =>
          blockquote(blockIdFor(path), ...children(paragraphs, path)),
    ),
    weight: 1,
  },
  {
    arbitrary: FastCheck.array(paragraphArbitrary, { minLength: 1, maxLength: 2 }).map(
      (paragraphs): NodeBuilder =>
        (path) =>
          privateSection(
            { blockId: blockIdFor(path), gate: CIRCLE_GATE },
            ...children(paragraphs, path),
          ),
    ),
    weight: 1,
  },
  {
    arbitrary: FastCheck.constant<NodeBuilder>((path) => hiddenBlock(anchorIdFor(path))),
    weight: 2,
  },
);

const storyDocArbitrary = FastCheck.tuple(
  FastCheck.option(textArbitrary, { nil: "" }),
  FastCheck.array(blockArbitrary, { maxLength: 6 }),
).map(([title, blocks]) => {
  const doc = schema.nodeFromJSON(
    storyDocJson(title, ...Array.map(blocks, (block, index) => block(`${index}`))),
  );

  doc.check();

  return doc;
});

const targetArbitrary = FastCheck.nat();

const spanArbitrary = FastCheck.integer({ min: 1, max: 6 });

const editArbitrary = FastCheck.oneof(
  FastCheck.record({
    _tag: FastCheck.constant("InsertText" as const),
    target: targetArbitrary,
    offset: targetArbitrary,
    value: textArbitrary,
    marks: markSetArbitrary,
  }),
  FastCheck.record({
    _tag: FastCheck.constant("DeleteText" as const),
    target: targetArbitrary,
    offset: targetArbitrary,
    span: spanArbitrary,
  }),
  FastCheck.record({
    _tag: FastCheck.constant("ToggleMark" as const),
    target: targetArbitrary,
    offset: targetArbitrary,
    span: spanArbitrary,
    mark: FastCheck.constantFrom(BOLD, ITALIC, CODE, LINK, GATE),
  }),
  FastCheck.record({
    _tag: FastCheck.constant("InsertBlock" as const),
    target: targetArbitrary,
    value: textArbitrary,
  }),
  FastCheck.record({ _tag: FastCheck.constant("DeleteBlock" as const), target: targetArbitrary }),
  FastCheck.record({
    _tag: FastCheck.constant("MoveBlock" as const),
    target: targetArbitrary,
    offset: targetArbitrary,
  }),
  FastCheck.record({
    _tag: FastCheck.constant("SetHeading" as const),
    target: targetArbitrary,
    level: FastCheck.constantFrom(1, 2, 3),
  }),
  FastCheck.record({ _tag: FastCheck.constant("SetParagraph" as const), target: targetArbitrary }),
  FastCheck.record({
    _tag: FastCheck.constant("Split" as const),
    target: targetArbitrary,
    offset: targetArbitrary,
  }),
  FastCheck.record({ _tag: FastCheck.constant("Join" as const), target: targetArbitrary }),
  FastCheck.record({
    _tag: FastCheck.constant("SetLanguage" as const),
    target: targetArbitrary,
    language: FastCheck.constantFrom("typescript", "python"),
  }),
);

type StoryEdit = typeof editArbitrary extends FastCheck.Arbitrary<infer Edit> ? Edit : never;

const childBoundaries = (parent: Node, start: number) =>
  Array.scan(parent.children, start, (position, child) => position + child.nodeSize);

const locate = (parent: Node, parentStart: number): ReadonlyArray<LocatedBlock> => {
  const positions = childBoundaries(parent, parentStart);

  return Array.flatMap(parent.children, (node, index) => [
    { node, pos: positions[index], parent, parentStart },
    ...(node.isLeaf || node.inlineContent ? [] : locate(node, positions[index] + 1)),
  ]);
};

const pick = <A>(items: ReadonlyArray<A>, target: number) =>
  Array.get(items, target % Math.max(items.length, 1));

const blocksWhere = (doc: Node, predicate: (node: Node) => boolean) =>
  Array.filter(locate(doc, 0), ({ node }) => predicate(node));

const isTypeIn =
  (...names: ReadonlyArray<string>) =>
  (node: Node) =>
    names.includes(node.type.name);

const inlinePos = ({ node, pos }: LocatedBlock, offset: number) =>
  pos + 1 + (offset % (node.content.size + 1));

const inlineRange = (block: LocatedBlock, offset: number, span: number) => {
  const from = inlinePos(block, offset);

  return { from, to: Math.min(from + span, block.pos + 1 + block.node.content.size) };
};

const siblingBoundaries = ({ parent, parentStart }: LocatedBlock) =>
  Array.drop(childBoundaries(parent, parentStart), parent.type.name === "doc" ? 1 : 0);

const insertionPoints = (doc: Node, edit: number, value: string) => {
  const paragraphJson = paragraph(`n${edit}`, text(value));
  const containers = blocksWhere(
    doc,
    isTypeIn("blockquote", "listItem", STORY_NODE.privateSection),
  );
  const lists = blocksWhere(doc, isTypeIn("bulletList", "orderedList"));

  return [
    ...Array.map(Array.drop(childBoundaries(doc, 0), 1), (pos) => ({ pos, json: paragraphJson })),
    ...Array.flatMap(containers, ({ node, pos }) =>
      Array.map(childBoundaries(node, pos + 1), (at) => ({ pos: at, json: paragraphJson })),
    ),
    ...Array.flatMap(lists, ({ node, pos }) =>
      Array.map(childBoundaries(node, pos + 1), (at) => ({
        pos: at,
        json: listItem(`n${edit}i`, paragraphJson),
      })),
    ),
  ];
};

const editTransform = (doc: Node, edit: StoryEdit, index: number) => {
  const transform = new Transform(doc);
  const textblocks = blocksWhere(doc, (node) => node.isTextblock);
  const prose = blocksWhere(doc, isTypeIn("paragraph", "heading"));
  const blocks = blocksWhere(doc, (node) => node.isBlock && node.type.name !== STORY_NODE.title);

  return Match.value(edit).pipe(
    Match.tag("InsertText", ({ target, offset, value, marks }) =>
      Option.map(pick(textblocks, target), (block) => {
        const markSet = Array.map(marks, (mark) => schema.markFromJSON(mark));
        const allowed = block.node.type.allowsMarks(markSet) ? markSet : [];

        return transform.insert(inlinePos(block, offset), schema.text(value, allowed));
      }),
    ),
    Match.tag("DeleteText", ({ target, offset, span }) =>
      Option.map(pick(textblocks, target), (block) => {
        const { from, to } = inlineRange(block, offset, span);

        return transform.delete(from, to);
      }),
    ),
    Match.tag("ToggleMark", ({ target, offset, span, mark }) =>
      Option.map(pick(textblocks, target), (block) => {
        const { from, to } = inlineRange(block, offset, span);
        const instance = schema.markFromJSON(mark);

        return doc.rangeHasMark(from, to, instance.type)
          ? transform.removeMark(from, to, instance.type)
          : transform.addMark(from, to, instance);
      }),
    ),
    Match.tag("InsertBlock", ({ target, value }) =>
      Option.map(pick(insertionPoints(doc, index, value), target), ({ pos, json }) =>
        transform.insert(pos, schema.nodeFromJSON(json)),
      ),
    ),
    Match.tag("DeleteBlock", ({ target }) =>
      Option.map(pick(blocks, target), ({ node, pos }) =>
        transform.delete(pos, pos + node.nodeSize),
      ),
    ),
    Match.tag("MoveBlock", ({ target, offset }) =>
      Option.flatMap(pick(blocks, target), (block) =>
        Option.map(pick(siblingBoundaries(block), offset), (destination) => {
          transform.delete(block.pos, block.pos + block.node.nodeSize);

          return transform.insert(transform.mapping.map(destination), block.node);
        }),
      ),
    ),
    Match.tag("SetHeading", ({ target, level }) =>
      Option.map(pick(prose, target), ({ node, pos }) =>
        transform.setNodeMarkup(pos, schema.nodes.heading, {
          [STORY_BLOCK_ID_ATTR]: node.attrs[STORY_BLOCK_ID_ATTR],
          level,
        }),
      ),
    ),
    Match.tag("SetParagraph", ({ target }) =>
      Option.map(pick(blocksWhere(doc, isTypeIn("heading")), target), ({ node, pos }) =>
        transform.setNodeMarkup(pos, schema.nodes.paragraph, {
          [STORY_BLOCK_ID_ATTR]: node.attrs[STORY_BLOCK_ID_ATTR],
        }),
      ),
    ),
    Match.tag("Split", ({ target, offset }) =>
      Option.map(pick(prose, target), (block) => {
        const at = inlinePos(block, offset);

        return transform.split(at).setNodeAttribute(at + 1, STORY_BLOCK_ID_ATTR, `s${index}`);
      }),
    ),
    Match.tag("Join", ({ target }) =>
      pipe(
        pick(blocks, target),
        Option.map(({ node, pos }) => pos + node.nodeSize),
        Option.filter((pos) => canJoin(doc, pos)),
        Option.map((pos) => transform.join(pos)),
      ),
    ),
    Match.tag("SetLanguage", ({ target, language }) =>
      Option.map(pick(blocksWhere(doc, isTypeIn("codeBlock")), target), ({ pos }) =>
        transform.setNodeAttribute(pos, "language", language),
      ),
    ),
    Match.exhaustive,
  );
};

const ancestryKey = (node: Node) => String(node.attrs[STORY_BLOCK_ID_ATTR] ?? node.type.name);

const anchorChains = (parent: Node, ancestry: string): ReadonlyArray<string> =>
  Array.flatMap(parent.children, (child) =>
    isAnchorNode(child)
      ? [`${stableKey(child.toJSON())}@${ancestry}`]
      : anchorChains(child, `${ancestry}/${ancestryKey(child)}`),
  );

const sameAnchorChains = (base: Node, next: Node) =>
  Array.getEquivalence(Equivalence.string)(anchorChains(base, ""), anchorChains(next, ""));

const applyEdit = (doc: Node, edit: StoryEdit, index: number) =>
  pipe(
    Either.getRight(Either.try(() => editTransform(doc, edit, index))),
    Option.flatten,
    Option.map((transform) => transform.doc),
    Option.filter(
      (candidate) =>
        Either.isRight(Either.try(() => candidate.check())) && sameAnchorChains(doc, candidate),
    ),
    Option.getOrElse(() => doc),
  );

const reparse = (doc: Node) => schema.nodeFromJSON(doc.toJSON());

export const recreatePairArbitrary = FastCheck.tuple(
  storyDocArbitrary,
  FastCheck.array(editArbitrary, { maxLength: 8 }),
).map(([base, edits]) => ({
  base: reparse(base),
  next: reparse(Array.reduce(edits, base, (doc, edit, index) => applyEdit(doc, edit, index))),
}));

export const touchedAnchors = (base: Node, transform: Transform) =>
  Array.filterMap(collectAnchors(base), ({ id, pos }) => {
    const start = transform.mapping.mapResult(pos, 1);
    const end = transform.mapping.mapResult(pos + 1, -1);
    const landed = Option.fromNullable(transform.doc.nodeAt(start.pos));
    const kept =
      !end.deletedBefore &&
      end.pos - start.pos === 1 &&
      Option.exists(
        landed,
        (node) => isAnchorNode(node) && node.attrs[STORY_ANCHOR_ID_ATTR] === id,
      );

    return Option.liftPredicate(id, () => !kept);
  });
