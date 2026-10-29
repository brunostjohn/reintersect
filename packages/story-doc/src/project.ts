import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Fragment, type Node } from "@tiptap/pm/model";
import { Array, Either, Match, pipe } from "effect";
import {
  anchorNode,
  blockRegionKey,
  childPositions,
  collectAnchors,
  inlineRegionKey,
  type LocatedNode,
} from "./anchors.ts";
import { expansionMap } from "./expansion.ts";
import { checkViewSafe, passesGate, passesNodeGates } from "./leak.ts";
import {
  type AnchorEntry,
  type AnchorKind,
  LeakViolation,
  type Projection,
  type ProjectOptions,
  type Signature,
} from "./types.ts";

interface Piece {
  readonly nodes: ReadonlyArray<Node>;
  readonly anchors: ReadonlyArray<AnchorEntry>;
  readonly viewSize: number;
  readonly changed: boolean;
}

interface HiddenRegion {
  readonly kind: AnchorKind;
  readonly regionKey: string;
  readonly coreFrom: number;
  readonly coreTo: number;
}

const unchanged = (node: Node): Piece => ({
  nodes: [node],
  anchors: [],
  viewSize: node.nodeSize,
  changed: false,
});

const shiftAnchors = (anchors: ReadonlyArray<AnchorEntry>, offset: number) =>
  Array.map(anchors, (anchor) => ({ ...anchor, viewPos: anchor.viewPos + offset }));

const concatPieces = (pieces: ReadonlyArray<Piece>): Piece => {
  const starts = Array.scan(pieces, 0, (start, piece) => start + piece.viewSize);

  return {
    nodes: Array.flatMap(pieces, (piece) => piece.nodes),
    anchors: Array.flatMap(Array.zip(pieces, starts), ([piece, start]) =>
      shiftAnchors(piece.anchors, start),
    ),
    viewSize: Array.lastNonEmpty(starts),
    changed: Array.some(pieces, (piece) => piece.changed),
  };
};

const wrap = (node: Node, content: Piece): Piece =>
  content.changed
    ? {
        nodes: [node.copy(Fragment.fromArray(content.nodes))],
        anchors: shiftAnchors(content.anchors, 1),
        viewSize: content.viewSize + 2,
        changed: true,
      }
    : unchanged(node);

const anchorPiece = (region: HiddenRegion, options: ProjectOptions): Piece => {
  const id = options.anchorId(region.regionKey);

  return {
    nodes: [anchorNode(options.schema, { kind: region.kind, id })],
    anchors: [{ ...region, id, viewPos: 0 }],
    viewSize: 1,
    changed: true,
  };
};

const isHiddenSection = (node: Node, signature: Signature) =>
  node.type.name === STORY_NODE.privateSection && !passesGate(signature, node.attrs.gate);

const isHiddenInline = (node: Node, signature: Signature) => !passesNodeGates(signature, node);

const holdsHiddenChart = (node: Node, signature: Signature): boolean =>
  (node.type.name === STORY_NODE.chart && !passesNodeGates(signature, node)) ||
  Array.some(node.children, (child) => holdsHiddenChart(child, signature));

const blockAnchor = (located: LocatedNode, options: ProjectOptions) =>
  anchorPiece(
    {
      kind: "block",
      regionKey: blockRegionKey(located),
      coreFrom: located.pos,
      coreTo: located.pos + located.node.nodeSize,
    },
    options,
  );

const projectInline = (block: LocatedNode, options: ProjectOptions) => {
  const hidden = (child: LocatedNode) => isHiddenInline(child.node, options.signature);
  const runs = Array.match(childPositions(block.node, block.pos + 1), {
    onEmpty: Array.empty<Array.NonEmptyArray<LocatedNode>>,
    onNonEmpty: (children) => Array.groupWith(children, (a, b) => hidden(a) === hidden(b)),
  });
  const hiddenBefore = Array.scan(runs, 0, (count, run) =>
    hidden(Array.headNonEmpty(run)) ? count + 1 : count,
  );

  return concatPieces(
    Array.zipWith(runs, hiddenBefore, (run, index) => {
      const last = Array.lastNonEmpty(run);

      return hidden(Array.headNonEmpty(run))
        ? anchorPiece(
            {
              kind: "inline",
              regionKey: inlineRegionKey({ block, index }),
              coreFrom: Array.headNonEmpty(run).pos,
              coreTo: last.pos + last.node.nodeSize,
            },
            options,
          )
        : concatPieces(Array.map(run, ({ node }) => unchanged(node)));
    }),
  );
};

const projectNode = (located: LocatedNode, options: ProjectOptions): Piece =>
  Match.value(located.node).pipe(
    Match.when(
      (node: Node) => isHiddenSection(node, options.signature),
      () => blockAnchor(located, options),
    ),
    Match.when(
      (node: Node) => node.isTextblock,
      (node) => wrap(node, projectInline(located, options)),
    ),
    Match.when((node: Node) => node.isLeaf, unchanged),
    Match.orElse((node) =>
      wrap(
        node,
        concatPieces(
          Array.map(childPositions(node, located.pos + 1), (child) => projectNode(child, options)),
        ),
      ),
    ),
  );

const anchorsMatch = (doc: Node, anchors: ReadonlyMap<string, AnchorEntry>) => {
  const collected = collectAnchors(doc);

  return (
    collected.length === anchors.size &&
    Array.every(collected, ({ id, pos }) => id !== null && anchors.get(id)?.viewPos === pos)
  );
};

const projectTopBlock = (located: LocatedNode, options: ProjectOptions) =>
  holdsHiddenChart(located.node, options.signature)
    ? blockAnchor(located, options)
    : projectNode(located, options);

export const project = (core: Node, options: ProjectOptions) => {
  const content = concatPieces(
    Array.map(childPositions(core, 0), (child) => projectTopBlock(child, options)),
  );
  const doc = content.changed ? core.copy(Fragment.fromArray(content.nodes)) : core;
  const anchors: ReadonlyMap<string, AnchorEntry> = new Map(
    Array.map(content.anchors, (anchor) => [anchor.id, anchor] as const),
  );
  const expansion = expansionMap({ anchors });

  return pipe(
    checkViewSafe(doc, options),
    Either.filterOrLeft(
      () => anchorsMatch(doc, anchors),
      () => new LeakViolation({ reason: "anchorMismatch" }),
    ),
    Either.map((): Projection => ({ doc, anchors, expansion, collapse: expansion.invert() })),
  );
};
