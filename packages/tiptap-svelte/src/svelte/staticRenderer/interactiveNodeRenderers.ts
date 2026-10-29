import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import type { NodeRendererOptions } from "./types";
import { createRender } from "@humanspeak/svelte-render";
import { STORY_BLOCK_ID_ATTR, STORY_NODE } from "@reintersect/tiptap/isomorphic";
import AgentBlockNode from "#svelte/nodes/agentBlock/AgentBlockNode.svelte";
import InteractiveCodeBlock from "#svelte/nodes/codeBlock/InteractiveCodeBlock.svelte";
import CustomEmojiNode from "#svelte/nodes/customEmoji/CustomEmojiNode.svelte";
import ExternalReferenceNode from "#svelte/nodes/externalReference/ExternalReferenceNode.svelte";
import FileNodeChooser from "#svelte/nodes/file/components/FileNodeChooser.svelte";
import ImageNode from "#svelte/nodes/image/components/ImageNode.svelte";
import IntegrationBlockNode from "#svelte/nodes/integrationBlock/IntegrationBlockNode.svelte";
import MentionNode from "#svelte/nodes/mention/MentionNode.svelte";
import PollNode from "#svelte/nodes/poll/PollNode.svelte";
import QuoteNode from "#svelte/nodes/quote/QuoteNode.svelte";
import ReferenceBlockNode from "#svelte/nodes/referenceBlock/ReferenceBlockNode.svelte";
import AgentPromptNode from "#svelte/nodes/story/agentPrompt/AgentPromptNode.svelte";
import HiddenBlockNode from "#svelte/nodes/story/hidden/HiddenBlockNode.svelte";
import HiddenInlineNode from "#svelte/nodes/story/hidden/HiddenInlineNode.svelte";
import MessageRunNode from "#svelte/nodes/story/messageRun/MessageRunNode.svelte";
import PrivateSectionNode from "#svelte/nodes/story/privateSection/PrivateSectionNode.svelte";
import StoryChartNode from "#svelte/nodes/story/storyChart/StoryChartNode.svelte";
import StoryLiveNode from "#svelte/nodes/story/storyLive/StoryLiveNode.svelte";
import StoryRegionNode from "#svelte/nodes/story/storyRegion/StoryRegionNode.svelte";
import StoryTitleNode from "#svelte/nodes/story/storyTitle/StoryTitleNode.svelte";
import VideoNode from "#svelte/nodes/video/components/VideoNode.svelte";
import VideoMomentNode from "#svelte/nodes/videoMoment/VideoMomentNode.svelte";
import { StaticNodeViewWrapper } from "./components";
import { planRenderSegments, sanitizeRenderConfigs } from "./renderSegments";

const createNodeViewRenderer =
  (render: (options: NodeRendererOptions) => ComponentRenderConfig) =>
  (options: NodeRendererOptions) =>
    createRender(StaticNodeViewWrapper, {
      as: options.node.isInline ? "span" : "div",
      nodeType: options.node.type.name,
    }).slot(render(options));

const collapsedChildren = ({ children }: NodeRendererOptions) =>
  planRenderSegments(sanitizeRenderConfigs(children)).collapsedChildren;

export const interactiveNodeRenderers: Record<
  string,
  (options: NodeRendererOptions) => ComponentRenderConfig
> = {
  poll: createNodeViewRenderer(({ node }) =>
    createRender(PollNode, { attrs: node.attrs as PollAttrs }),
  ),
  externalReference: createNodeViewRenderer(({ node }) =>
    createRender(ExternalReferenceNode, { ...node.attrs }),
  ),
  referenceBlock: createNodeViewRenderer(({ node }) =>
    createRender(ReferenceBlockNode, { ...node.attrs }),
  ),
  agentBlock: createNodeViewRenderer(({ node }) =>
    createRender(AgentBlockNode, { kind: node.attrs.kind, id: node.attrs.id }),
  ),
  integrationBlock: createNodeViewRenderer(({ node }) =>
    createRender(IntegrationBlockNode, { attrs: node.attrs }),
  ),
  image: createNodeViewRenderer(({ node }) => createRender(ImageNode, { ...node.attrs })),
  codeBlock: createNodeViewRenderer(({ node }) =>
    createRender(InteractiveCodeBlock, {
      language: node.attrs?.language || null,
      content: node.textContent,
    }),
  ),
  file: createNodeViewRenderer(({ node }) =>
    createRender(FileNodeChooser, {
      ...node.attrs,
    }),
  ),
  mention: createNodeViewRenderer(({ node }) =>
    createRender(MentionNode, {
      ...node.attrs,
    }),
  ),
  customEmoji: createNodeViewRenderer(({ node }) =>
    createRender(CustomEmojiNode, {
      ...node.attrs,
    }),
  ),
  quote: createNodeViewRenderer(({ node, children }) =>
    createRender(QuoteNode, { attrs: node.attrs, node: node.toJSON() }).slot(
      ...planRenderSegments(sanitizeRenderConfigs(children)).collapsedChildren,
    ),
  ),
  video: createNodeViewRenderer(({ node }) =>
    createRender(VideoNode, {
      id: node.attrs.id,
      title: node.attrs.title,
      size: node.attrs.size,
      type: node.attrs.type,
      durationMs: node.attrs.durationMs,
      aspectRatio: node.attrs.aspectRatio,
    }),
  ),
  videoMoment: createNodeViewRenderer(({ node }) =>
    createRender(VideoMomentNode, {
      assetId: node.attrs.assetId,
      timeMs: node.attrs.timeMs,
      label: node.attrs.label,
    }),
  ),
  [STORY_NODE.title]: (options) =>
    createRender(StoryTitleNode, {
      emoji: options.node.attrs.emoji,
      empty: options.node.childCount === 0,
    }).slot(...collapsedChildren(options)),
  [STORY_NODE.region]: createNodeViewRenderer(({ node }) =>
    createRender(StoryRegionNode, { kind: node.attrs.kind }),
  ),
  [STORY_NODE.privateSection]: (options) =>
    createRender(PrivateSectionNode, {
      gate: options.node.attrs.gate,
      blockId: options.node.attrs[STORY_BLOCK_ID_ATTR],
    }).slot(...collapsedChildren(options)),
  [STORY_NODE.hiddenBlock]: createNodeViewRenderer(() => createRender(HiddenBlockNode)),
  [STORY_NODE.hiddenInline]: createNodeViewRenderer(() => createRender(HiddenInlineNode)),
  [STORY_NODE.agentPrompt]: (options) =>
    createRender(AgentPromptNode, {
      blockId: options.node.attrs[STORY_BLOCK_ID_ATTR],
      state: options.node.attrs.state,
      empty: options.node.childCount === 0,
    }).slot(...collapsedChildren(options)),
  [STORY_NODE.live]: createNodeViewRenderer(({ node }) =>
    createRender(StoryLiveNode, { kind: node.attrs.kind }),
  ),
  [STORY_NODE.messageRun]: createNodeViewRenderer(({ node }) =>
    createRender(MessageRunNode, { attrs: node.attrs }),
  ),
  [STORY_NODE.chart]: createNodeViewRenderer(({ node }) =>
    createRender(StoryChartNode, { chart: node.attrs.chart, sources: node.attrs.sources }),
  ),
};
