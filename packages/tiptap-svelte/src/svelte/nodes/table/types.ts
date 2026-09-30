import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export interface PositionedNode {
  readonly node: ProseMirrorNode;
  readonly pos: number;
}

export interface TableBounds {
  readonly rows: number;
  readonly columns: number;
}
