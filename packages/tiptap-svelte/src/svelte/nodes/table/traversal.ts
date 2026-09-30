import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { PositionedNode } from "./types.ts";
import { Array } from "effect";

export const isTableNode = (node: ProseMirrorNode) => node.type.spec.tableRole === "table";

const positionedChildren = (node: ProseMirrorNode, contentStart: number) =>
  Array.mapAccum(
    node.children,
    contentStart,
    (pos, child) => [pos + child.nodeSize, { node: child, pos }] as const,
  )[1];

const tablesWithin = (positioned: PositionedNode): ReadonlyArray<PositionedNode> => {
  if (isTableNode(positioned.node)) return [positioned];
  if (positioned.node.isTextblock) return [];

  return Array.flatMap(positionedChildren(positioned.node, positioned.pos + 1), tablesWithin);
};

export const positionedTables = (doc: ProseMirrorNode) =>
  Array.flatMap(positionedChildren(doc, 0), tablesWithin);

export const positionedCells = ({ node, pos }: PositionedNode) =>
  Array.flatMap(positionedChildren(node, pos + 1), (row) =>
    positionedChildren(row.node, row.pos + 1),
  );
