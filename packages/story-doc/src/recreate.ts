import { Fragment, type Node, type Schema as ProseMirrorSchema } from "@tiptap/pm/model";
import { Transform } from "@tiptap/pm/transform";
import { Array } from "effect";
import { diffChildren } from "./diffBlocks.ts";

export interface RecreateOptions {
  readonly schema: ProseMirrorSchema;
}

const joinTextRuns = (node: Node): Node =>
  node.isLeaf ? node : node.copy(Fragment.fromArray(Array.map(node.children, joinTextRuns)));

export const recreateSteps = (base: Node, next: Node, { schema }: RecreateOptions) => {
  const transform = new Transform(base);
  const skips = diffChildren({
    transform,
    schema,
    base: base.content,
    next: next.content,
    start: 0,
  });

  return {
    transform,
    exact: joinTextRuns(transform.doc).eq(joinTextRuns(next)),
    skipped: skips.length,
  };
};
