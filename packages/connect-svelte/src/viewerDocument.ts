import type { JSONContent } from "@tiptap/core";
import { AGENT_BLOCK } from "@reintersect/tiptap/isomorphic";
import { Array, Match, Option, Predicate, pipe } from "effect";

const MEDIA_NODES: ReadonlyArray<unknown> = ["image", "file", "video"];

interface ViewerNodeOptions {
  readonly hasFile: (fileId: string) => boolean;
}

export interface ViewerDocumentOptions extends ViewerNodeOptions {
  readonly content: unknown;
}

const hasShownFile = (node: JSONContent, hasFile: ViewerNodeOptions["hasFile"]) => {
  const id = node.attrs?.id;

  return !Predicate.isString(id) || hasFile(id);
};

const viewerNodes = (node: JSONContent, options: ViewerNodeOptions): ReadonlyArray<JSONContent> =>
  Match.value(node.type).pipe(
    Match.when(AGENT_BLOCK, () => []),
    Match.when(
      (type) => Array.contains(MEDIA_NODES, type),
      () => (hasShownFile(node, options.hasFile) ? [node] : []),
    ),
    Match.orElse(() =>
      Option.match(Option.fromNullable(node.content), {
        onNone: () => [node],
        onSome: (children) => [
          { ...node, content: Array.flatMap(children, (child) => viewerNodes(child, options)) },
        ],
      }),
    ),
  );

export const viewerDocument = ({ content, ...options }: ViewerDocumentOptions) =>
  pipe(
    Option.liftPredicate(content, Predicate.isRecord),
    Option.flatMap((document) => Array.head(viewerNodes(document as JSONContent, options))),
    Option.getOrElse((): JSONContent => ({ type: "doc", content: [] })),
  );
