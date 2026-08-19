import type { Extensions, JSONContent } from "@tiptap/core";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
import { Array, Option, pipe } from "effect";
import { memoExtension } from "./memoExtension";

const details = memoExtension(() =>
  Details.configure({
    persist: true,
    openClassName: "is-open",
    HTMLAttributes: { class: "tiptap-details" },
    renderToggleButton: ({ element, isOpen, node }) => {
      const label = node.firstChild?.textContent || "decision details";

      element.setAttribute("aria-label", `${isOpen ? "Collapse" : "Expand"} ${label}`);
    },
  }),
);
const detailsSummary = memoExtension(() =>
  DetailsSummary.configure({ HTMLAttributes: { class: "tiptap-details-summary" } }),
);
const detailsContent = memoExtension(() =>
  DetailsContent.configure({ HTMLAttributes: { class: "tiptap-details-content" } }),
);

export const getDecisionDetailsExtensions = (): Extensions => [
  details(),
  detailsSummary(),
  detailsContent(),
];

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
