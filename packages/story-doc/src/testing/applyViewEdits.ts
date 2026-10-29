import type { Node } from "@tiptap/pm/model";
import type { ViewEdit } from "./viewEdits.ts";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment } from "@tiptap/pm/model";
import { canJoin, Transform } from "@tiptap/pm/transform";
import { Array, Either, HashSet, Match, Option, Predicate, pipe } from "effect";
import { anchorNode, childPositions, collectAnchors } from "#anchors";
import { ANCHOR_ID_LENGTH } from "#constants";
import { paragraph, text } from "./builders.ts";
import { keepsGateMarks } from "./gateMarkRules.ts";
import { keepsSectionMembership } from "./sectionRules.ts";

export interface ApplyViewEditsOptions {
  readonly doc: Node;
  readonly edits: ReadonlyArray<ViewEdit>;
  readonly idPrefix: string;
  readonly foreignAnchorIds: ReadonlyArray<string>;
  readonly hiddenBlockIds: ReadonlyArray<string>;
  readonly clientRules: boolean;
}

interface EditOptions {
  readonly doc: Node;
  readonly edit: ViewEdit;
  readonly foreignAnchorIds: ReadonlyArray<string>;
  readonly hiddenBlockIds: ReadonlyArray<string>;
}

interface FreshIdsOptions {
  readonly transform: Transform;
  readonly prefix: string;
  readonly keepDuplicates: boolean;
}

interface Located {
  readonly node: Node;
  readonly pos: number;
  readonly parent: Node;
}

const FABRICATED_ANCHOR_ID = "fabricated".padEnd(ANCHOR_ID_LENGTH, "0");

const CONTAINER_TYPES: ReadonlyArray<string> = [
  "blockquote",
  "listItem",
  STORY_NODE.privateSection,
];

const LIST_TYPES: ReadonlyArray<string> = ["bulletList", "orderedList"];

const PROSE_TYPES: ReadonlyArray<string> = ["paragraph", "heading"];

const UNWRAP_TYPES: ReadonlyArray<string> = [
  ...LIST_TYPES,
  "blockquote",
  STORY_NODE.privateSection,
];

const located = (parent: Node, contentStart: number): ReadonlyArray<Located> =>
  Array.flatMap(childPositions(parent, contentStart), ({ node, pos }) => [
    { node, pos, parent },
    ...(node.isLeaf || node.inlineContent ? [] : located(node, pos + 1)),
  ]);

const nodesWhere = (doc: Node, predicate: (node: Node) => boolean) =>
  Array.filter(located(doc, 0), ({ node }) => predicate(node));

const isTypeIn = (names: ReadonlyArray<string>) => (node: Node) => names.includes(node.type.name);

const pick = <A>(items: ReadonlyArray<A>, index: number) =>
  Array.get(items, index % Math.max(items.length, 1));

const inlinePos = ({ node, pos }: Located, offset: number) =>
  pos + 1 + (offset % (node.content.size + 1));

const inlineRange = (block: Located, offset: number, length: number) => {
  const from = inlinePos(block, offset);

  return { from, to: Math.min(from + length, block.pos + 1 + block.node.content.size) };
};

const boundaries = (parent: Node, contentStart: number) =>
  Array.scan(parent.children, contentStart, (pos, child) => pos + child.nodeSize);

const docBoundaries = (doc: Node) => Array.drop(boundaries(doc, 0), 1);

const blockInsertionPoints = (doc: Node) => [
  ...docBoundaries(doc),
  ...Array.flatMap(nodesWhere(doc, isTypeIn(CONTAINER_TYPES)), ({ node, pos }) =>
    boundaries(node, pos + 1),
  ),
];

const listInsertionPoints = (doc: Node) =>
  Array.flatMap(nodesWhere(doc, isTypeIn(LIST_TYPES)), ({ node, pos }) =>
    boundaries(node, pos + 1),
  );

const insertionPointsFor = (doc: Node, node: Node) =>
  node.type.name === "listItem" ? listInsertionPoints(doc) : blockInsertionPoints(doc);

const unwrapped = (node: Node) =>
  LIST_TYPES.includes(node.type.name)
    ? Fragment.fromArray(Array.flatMap(node.children, (item) => item.children))
    : node.content;

const editTransform = ({ doc, edit, foreignAnchorIds, hiddenBlockIds }: EditOptions) => {
  const { schema } = doc.type;
  const transform = new Transform(doc);
  const textblocks = nodesWhere(doc, (node) => node.isTextblock);
  const prose = nodesWhere(doc, isTypeIn(PROSE_TYPES));
  const blocks = nodesWhere(doc, (node) => node.isBlock && node.type.name !== STORY_NODE.title);
  const anchors = collectAnchors(doc);

  return Match.value(edit).pipe(
    Match.tag("InsertText", ({ target: index, offset, value, marks }) =>
      Option.map(pick(textblocks, index), (block) => {
        const markSet = Array.map(marks, (mark) => schema.markFromJSON(mark));
        const allowed = block.node.type.allowsMarks(markSet) ? markSet : [];

        return transform.insert(inlinePos(block, offset), schema.text(value, allowed));
      }),
    ),
    Match.tag("DeleteText", ({ target: index, offset, span: length }) =>
      Option.map(pick(textblocks, index), (block) => {
        const { from, to } = inlineRange(block, offset, length);

        return transform.delete(from, to);
      }),
    ),
    Match.tag("DeleteRange", ({ target: index, offset, reach, endOffset }) => {
      const start = index % Math.max(textblocks.length, 1);

      return Option.map(
        Option.all([Array.get(textblocks, start), Array.get(textblocks, start + reach)]),
        ([from, to]) => transform.delete(inlinePos(from, offset), inlinePos(to, endOffset)),
      );
    }),
    Match.tag("ToggleMark", ({ target: index, offset, span: length, mark }) =>
      Option.map(pick(textblocks, index), (block) => {
        const { from, to } = inlineRange(block, offset, length);
        const instance = schema.markFromJSON(mark);

        return doc.rangeHasMark(from, to, instance.type)
          ? transform.removeMark(from, to, instance.type)
          : transform.addMark(from, to, instance);
      }),
    ),
    Match.tag("ClearFormatting", ({ target: index, offset, span: length }) =>
      Option.map(pick(textblocks, index), (block) => {
        const { from, to } = inlineRange(block, offset, length);

        return transform.removeMark(from, to);
      }),
    ),
    Match.tag("Split", ({ target: index, offset, deep }) =>
      Option.map(pick(prose, index), (block) =>
        transform.split(
          inlinePos(block, offset),
          deep && block.parent.type.name === "listItem" ? 2 : 1,
        ),
      ),
    ),
    Match.tag("Join", ({ target: index }) =>
      pipe(
        pick(blocks, index),
        Option.map(({ node, pos }) => pos + node.nodeSize),
        Option.filter((pos) => canJoin(doc, pos)),
        Option.map((pos) => transform.join(pos)),
      ),
    ),
    Match.tag("SetHeading", ({ target: index, level }) =>
      Option.map(pick(prose, index), ({ node, pos }) =>
        transform.setNodeMarkup(pos, schema.nodes.heading, {
          [STORY_BLOCK_ID_ATTR]: node.attrs[STORY_BLOCK_ID_ATTR],
          level,
        }),
      ),
    ),
    Match.tag("SetParagraph", ({ target: index }) =>
      Option.map(pick(nodesWhere(doc, isTypeIn(["heading"])), index), ({ node, pos }) =>
        transform.setNodeMarkup(pos, schema.nodes.paragraph, {
          [STORY_BLOCK_ID_ATTR]: node.attrs[STORY_BLOCK_ID_ATTR],
        }),
      ),
    ),
    Match.tag("SetCodeBlock", ({ target: index }) =>
      Option.map(pick(prose, index), ({ node, pos }) =>
        transform.setBlockType(pos, pos + node.nodeSize, schema.nodes.codeBlock, {
          [STORY_BLOCK_ID_ATTR]: node.attrs[STORY_BLOCK_ID_ATTR],
        }),
      ),
    ),
    Match.tag("Wrap", ({ target: index, ordered }) =>
      Option.flatMap(pick(prose, index), ({ node, pos }) =>
        Option.map(
          Option.fromNullable(
            doc.resolve(pos + 1).blockRange(doc.resolve(pos + node.nodeSize - 1)),
          ),
          (range) =>
            transform.wrap(range, [
              { type: ordered ? schema.nodes.orderedList : schema.nodes.bulletList },
              { type: schema.nodes.listItem },
            ]),
        ),
      ),
    ),
    Match.tag("Unwrap", ({ target: index }) =>
      Option.map(pick(nodesWhere(doc, isTypeIn(UNWRAP_TYPES)), index), ({ node, pos }) =>
        transform.replaceWith(pos, pos + node.nodeSize, unwrapped(node)),
      ),
    ),
    Match.tag("InsertBlock", ({ target: index, value }) =>
      Option.map(pick(blockInsertionPoints(doc), index), (pos) =>
        transform.insert(pos, schema.nodeFromJSON(paragraph(null, text(value)))),
      ),
    ),
    Match.tag("DeleteBlock", ({ target: index }) =>
      Option.map(pick(blocks, index), ({ node, pos }) =>
        transform.delete(pos, pos + node.nodeSize),
      ),
    ),
    Match.tag("MoveBlock", ({ target: index, destination }) =>
      Option.flatMap(pick(blocks, index), (block) =>
        Option.map(pick(insertionPointsFor(doc, block.node), destination), (to) => {
          transform.delete(block.pos, block.pos + block.node.nodeSize);

          return transform.insert(transform.mapping.map(to), block.node);
        }),
      ),
    ),
    Match.tag("PasteBlock", ({ target: index, destination, origin, value }) =>
      pipe(
        origin === "copy"
          ? Option.map(pick(blocks, index), ({ node }) => node)
          : Option.map(pick(hiddenBlockIds, index), (blockId) =>
              schema.nodeFromJSON(paragraph(blockId, text(value))),
            ),
        Option.flatMap((pasted) =>
          Option.map(pick(insertionPointsFor(doc, pasted), destination), (to) =>
            transform.insert(to, pasted),
          ),
        ),
      ),
    ),
    Match.tag("PasteAnchor", ({ target: index, offset, source, inline }) =>
      Option.flatMap(
        pick(
          [
            ...Array.filterMap(anchors, ({ id }) => Option.fromNullable(id)),
            ...foreignAnchorIds,
            FABRICATED_ANCHOR_ID,
          ],
          source,
        ),
        (id) =>
          inline
            ? Option.map(pick(textblocks, index), (block) =>
                transform.insert(
                  inlinePos(block, offset),
                  anchorNode(schema, { kind: "inline", id }),
                ),
              )
            : Option.map(pick(docBoundaries(doc), index), (pos) =>
                transform.insert(pos, anchorNode(schema, { kind: "block", id })),
              ),
      ),
    ),
    Match.tag("DeleteAnchor", ({ target: index }) =>
      Option.map(pick(anchors, index), ({ pos }) => transform.delete(pos, pos + 1)),
    ),
    Match.tag("MoveAnchor", ({ target: index, destination, offset }) =>
      Option.flatMap(
        pick(
          Array.filter(anchors, ({ kind }) => kind === "inline"),
          index,
        ),
        ({ pos }) =>
          Option.map(
            Option.all([Option.fromNullable(doc.nodeAt(pos)), pick(textblocks, destination)]),
            ([anchor, block]) => {
              transform.delete(pos, pos + 1);

              return transform.insert(transform.mapping.map(inlinePos(block, offset)), anchor);
            },
          ),
      ),
    ),
    Match.exhaustive,
  );
};

const withFreshIds = ({ transform, prefix, keepDuplicates }: FreshIdsOptions) => {
  const back = transform.mapping.invert();
  const carriers = Array.map(
    Array.filter(located(transform.doc, 0), ({ node }) =>
      Predicate.hasProperty(node.attrs, STORY_BLOCK_ID_ATTR),
    ),
    ({ node, pos }) => ({
      pos,
      blockId: Option.liftPredicate(node.attrs[STORY_BLOCK_ID_ATTR], Predicate.isString),
    }),
  );
  const [, repeats] = Array.mapAccum(
    Array.getSomes(Array.map(carriers, ({ blockId }) => blockId)),
    HashSet.empty<string>(),
    (seen, blockId) =>
      [
        HashSet.add(seen, blockId),
        Option.liftPredicate(blockId, () => HashSet.has(seen, blockId)),
      ] as const,
  );
  const duplicated = HashSet.fromIterable(Array.getSomes(repeats));
  const stale = Array.filter(carriers, ({ pos, blockId }) =>
    Option.match(blockId, {
      onNone: () => true,
      onSome: (id) =>
        !keepDuplicates && HashSet.has(duplicated, id) && back.mapResult(pos, 1).deleted,
    }),
  );

  Array.forEach(stale, ({ pos }, index) =>
    transform.setNodeAttribute(pos, STORY_BLOCK_ID_ATTR, `${prefix}${index}`),
  );

  return transform.doc;
};

const isValid = (doc: Node) => Either.isRight(Either.try(() => doc.check()));

export const applyViewEdits = ({
  doc,
  edits,
  idPrefix,
  foreignAnchorIds,
  hiddenBlockIds,
  clientRules,
}: ApplyViewEditsOptions) =>
  Array.reduce(edits, doc, (current, edit, index) =>
    pipe(
      Either.try(() =>
        pipe(
          editTransform({ doc: current, edit, foreignAnchorIds, hiddenBlockIds }),
          Option.filter(
            (transform) =>
              !clientRules || (keepsSectionMembership(transform) && keepsGateMarks(transform)),
          ),
          Option.map((transform) =>
            withFreshIds({
              transform,
              prefix: `${idPrefix}e${index}n`,
              keepDuplicates: edit._tag === "PasteBlock",
            }),
          ),
        ),
      ),
      Either.getRight,
      Option.flatten,
      Option.filter(isValid),
      Option.getOrElse(() => current),
    ),
  );
