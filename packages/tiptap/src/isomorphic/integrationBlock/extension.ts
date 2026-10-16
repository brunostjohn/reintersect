import type { JSONContent } from "@tiptap/core";
import { Either, Schema } from "effect";
import { createNodeBase } from "#lib/node.ts";
import {
  decodeIntegrationBlockAttrs,
  INTEGRATION_BLOCK,
  type IntegrationBlockAttrs,
  IntegrationBlockAttrsSchema,
  integrationBlockText,
} from "./attrs.ts";

export interface IntegrationBlockOptions {
  contexts?: Map<unknown, unknown>;
}

export const makeIntegrationBlockNode = (attrs: IntegrationBlockAttrs): JSONContent => ({
  type: INTEGRATION_BLOCK,
  attrs: Schema.decodeUnknownSync(IntegrationBlockAttrsSchema)(attrs),
});

const attrsFromElement = (element: HTMLElement) =>
  Either.match(
    decodeIntegrationBlockAttrs({
      blockId: element.getAttribute("data-block-id"),
      appId: element.getAttribute("data-app-id"),
      blockType: element.getAttribute("data-block-type"),
      title: element.getAttribute("data-title"),
      summary: element.getAttribute("data-summary"),
    }),
    { onLeft: () => false as const, onRight: (attrs) => attrs },
  );

export const IntegrationBlock = createNodeBase<IntegrationBlockOptions>({
  name: INTEGRATION_BLOCK,
  group: "block",
  atom: true,
  draggable: false,
  selectable: false,

  addOptions: () => ({}),

  addAttributes: () => ({
    blockId: { default: null },
    appId: { default: null },
    blockType: { default: null },
    title: { default: null },
    summary: { default: null },
  }),

  parseHTML: () => [
    { tag: `div[data-type="${INTEGRATION_BLOCK}"]`, priority: 1001, getAttrs: attrsFromElement },
  ],

  renderHTML: ({ node }) => [
    "div",
    {
      "data-type": INTEGRATION_BLOCK,
      "data-block-id": node.attrs.blockId,
      "data-app-id": node.attrs.appId,
      "data-block-type": node.attrs.blockType,
      "data-title": node.attrs.title,
      "data-summary": node.attrs.summary,
    },
  ],

  renderText: ({ node }) => integrationBlockText(node.attrs),
  renderMarkdown: (node) => integrationBlockText(node.attrs),
});
