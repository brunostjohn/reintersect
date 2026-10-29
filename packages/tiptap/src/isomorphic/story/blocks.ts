import { mergeAttributes } from "@tiptap/core";
import { createNodeBase } from "#lib/node.ts";
import { STORY_NODE } from "./attrs.ts";
import { storyDataAttribute, storyJsonAttribute } from "./html.ts";

const STORY_AGENT_PROMPT_CONTENT = "(text | mention | externalReference)*";

const storyAtomSelector = (name: string) => `div[data-type="${name}"]`;

export const StoryAgentPrompt = createNodeBase({
  name: STORY_NODE.agentPrompt,
  group: "block",
  content: STORY_AGENT_PROMPT_CONTENT,
  marks: "",
  isolating: true,

  addAttributes: () => ({
    runId: { default: null, rendered: false },
    askedByMemberId: { default: null, rendered: false },
    state: { default: "draft", rendered: false },
  }),

  parseHTML: () => [{ tag: storyAtomSelector(STORY_NODE.agentPrompt), priority: 1001 }],

  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-type": STORY_NODE.agentPrompt }),
    0,
  ],

  renderText: () => "",
  renderMarkdown: () => "",
});

export const StoryLive = createNodeBase({
  name: STORY_NODE.live,
  group: "block",
  atom: true,

  addAttributes: () => ({
    kind: storyDataAttribute({ key: "kind", html: "data-story-live" }),
  }),

  parseHTML: () => [{ tag: storyAtomSelector(STORY_NODE.live), priority: 1001 }],

  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-type": STORY_NODE.live }),
  ],

  renderText: () => "",
  renderMarkdown: () => "",
});

export const MessageRun = createNodeBase({
  name: STORY_NODE.messageRun,
  group: "block",
  atom: true,

  addAttributes: () => ({
    source: storyJsonAttribute({ key: "source", html: "data-source", fallback: null }),
    messageIds: storyJsonAttribute({ key: "messageIds", html: "data-message-ids", fallback: [] }),
  }),

  parseHTML: () => [{ tag: storyAtomSelector(STORY_NODE.messageRun), priority: 1001 }],

  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-type": STORY_NODE.messageRun }),
  ],

  renderText: () => "",
  renderMarkdown: () => "",
});

export const StoryChart = createNodeBase({
  name: STORY_NODE.chart,
  group: "block",
  atom: true,

  addAttributes: () => ({
    chart: storyJsonAttribute({ key: "chart", html: "data-chart", fallback: null }),
    sources: storyJsonAttribute({ key: "sources", html: "data-sources", fallback: [] }),
  }),

  parseHTML: () => [{ tag: storyAtomSelector(STORY_NODE.chart), priority: 1001 }],

  renderHTML: ({ HTMLAttributes }) => [
    "div",
    mergeAttributes(HTMLAttributes, { "data-type": STORY_NODE.chart }),
  ],

  renderText: () => "",
  renderMarkdown: () => "",
});
