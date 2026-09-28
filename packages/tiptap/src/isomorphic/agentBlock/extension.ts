import type { JSONContent } from "@tiptap/core";
import { Schema } from "effect";
import { createNodeBase } from "#lib/node.ts";
import {
  AGENT_BLOCK,
  type AgentBlockAttrs,
  AgentBlockAttrsSchema,
  agentBlockText,
} from "./attrs.ts";

export interface AgentBlockOptions {
  contexts?: Map<unknown, unknown>;
}

export const makeAgentBlockNode = (attrs: AgentBlockAttrs): JSONContent => ({
  type: AGENT_BLOCK,
  attrs: Schema.decodeUnknownSync(AgentBlockAttrsSchema)(attrs),
});

export const AgentBlock = createNodeBase<AgentBlockOptions>({
  name: AGENT_BLOCK,
  group: "block",
  atom: true,
  draggable: false,
  selectable: false,

  addOptions: () => ({}),

  addAttributes: () => ({
    kind: { default: null },
    id: { default: null },
  }),

  parseHTML: () => [{ tag: `div[data-type="${AGENT_BLOCK}"]`, priority: 1001, ignore: true }],

  renderHTML: ({ node }) => [
    "div",
    { "data-type": AGENT_BLOCK, "data-kind": node.attrs.kind, "data-id": node.attrs.id },
  ],

  renderText: ({ node }) => agentBlockText(node.attrs),
  renderMarkdown: (node) => agentBlockText(node.attrs),
});
