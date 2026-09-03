import type { JSONContent } from "@tiptap/core";
import { detailsNode, documentNode, paragraphNode } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";

interface DecisionDocumentNodeOptions {
  actionItems: ReadonlyArray<JSONContent>;
  context: ReadonlyArray<JSONContent>;
  summary: ReadonlyArray<JSONContent>;
}

export const decisionDocumentNode = ({
  actionItems,
  context,
  summary,
}: DecisionDocumentNodeOptions) =>
  documentNode([
    paragraphNode(summary),
    ...actionItems,
    ...(context.length === 0 ? [] : [detailsNode({ title: "Context", content: context })]),
  ]);

const childrenOf = (node: JSONContent) => Option.fromNullable(node.content);

export const decisionDocumentBlocks = (document: JSONContent) => {
  const blocks = document.content ?? [];
  const summary = pipe(
    Array.head(blocks),
    Option.filter(({ type }) => type === "paragraph"),
    Option.toArray,
  );
  const context = pipe(
    Array.findLast(blocks, ({ type }) => type === "details"),
    Option.flatMap(childrenOf),
    Option.flatMap(Array.findFirst(({ type }) => type === "detailsContent")),
    Option.flatMap(childrenOf),
    Option.getOrElse(() => Array.empty<JSONContent>()),
  );

  return { context, summary };
};

export const decisionSummaryDocument = (document: JSONContent | null | undefined) => {
  if (document == null) return document;

  const { summary } = decisionDocumentBlocks(document);
  if (Array.isEmptyReadonlyArray(summary)) return;

  return documentNode(summary);
};
