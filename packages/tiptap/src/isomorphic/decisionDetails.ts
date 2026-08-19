import type { Extensions } from "@tiptap/core";
import { Details, DetailsContent, DetailsSummary } from "@tiptap/extension-details";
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
