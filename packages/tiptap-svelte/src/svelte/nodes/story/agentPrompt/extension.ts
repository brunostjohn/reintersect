import { StoryAgentPrompt as StoryAgentPromptBase } from "@reintersect/tiptap/isomorphic";
import { createSvelteNode } from "#lib/svelte/index.ts";
import AgentPromptView from "./AgentPromptView.svelte";
import { AgentPromptKeymap } from "./agentPromptKeymap.ts";
import { AgentPromptLimit } from "./agentPromptLimit.ts";

export const StoryAgentPrompt = createSvelteNode(StoryAgentPromptBase)({
  component: AgentPromptView,
  addOptions() {
    return { ...this.parent?.(), contexts: new Map() };
  },
}).extend({
  addExtensions() {
    return [AgentPromptKeymap.configure({ contexts: this.options.contexts }), AgentPromptLimit];
  },
});
