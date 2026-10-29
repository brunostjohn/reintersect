import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Array } from "effect";
import {
  isCompositionTransaction,
  isYjsTransaction,
} from "#svelte/editor/editorExtensions/story/transactionOrigin.ts";
import { STORY_INSTRUCTION_MAX_LENGTH } from "#svelte/nodes/story/limits.ts";
import { agentPromptLength } from "./agentPromptState.ts";

const agentPromptLimitKey = new PluginKey("storyAgentPromptLimit");

const promptOverflow = (doc: Node) => {
  const overflows: number[] = [];

  doc.descendants((node) => {
    if (node.type.name !== STORY_NODE.agentPrompt) return !node.isTextblock;

    overflows.push(Math.max(0, agentPromptLength(node) - STORY_INSTRUCTION_MAX_LENGTH));

    return false;
  });

  return Array.reduce(overflows, 0, (total, overflow) => total + overflow);
};

export const keepsAgentPromptsWithinLimit = (tr: Transaction) =>
  !tr.docChanged ||
  isYjsTransaction(tr) ||
  isCompositionTransaction(tr) ||
  promptOverflow(tr.doc) <= promptOverflow(tr.before);

export const AgentPromptLimit = Extension.create({
  name: "storyAgentPromptLimit",

  addProseMirrorPlugins() {
    return [
      new Plugin({ key: agentPromptLimitKey, filterTransaction: keepsAgentPromptsWithinLimit }),
    ];
  },
});
