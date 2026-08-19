import type { JSONContent } from "@tiptap/core";
import { decisionDocumentBlocks } from "@reintersect/decisions";
import { documentNode } from "@reintersect/tiptap/isomorphic";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect } from "effect";

const plainTextOf = (blocks: ReadonlyArray<JSONContent>) =>
  convertToPlainText("decisions", documentNode(blocks));

export const decisionContextText = Effect.fn("decision.contextText")(function* (
  document: JSONContent,
) {
  const blocks = decisionDocumentBlocks(document);

  return yield* plainTextOf(blocks.context);
});

export const decisionDocumentText = Effect.fn("decision.documentText")((document: JSONContent) =>
  convertToPlainText("decisions", document),
);

export const decisionSummaryText = Effect.fn("decision.summaryText")(function* (
  document: JSONContent,
) {
  const blocks = decisionDocumentBlocks(document);

  return yield* plainTextOf(blocks.summary);
});

export const renderedDecisionText = Effect.fn("decision.renderedText")((document: JSONContent) =>
  Effect.all({
    contextText: decisionContextText(document),
    documentText: decisionDocumentText(document),
    summaryText: decisionSummaryText(document),
  }),
);
