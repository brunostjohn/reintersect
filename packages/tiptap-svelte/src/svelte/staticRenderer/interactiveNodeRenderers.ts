import type { ComponentRenderConfig } from "@humanspeak/svelte-render";
import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import type { NodeRendererOptions } from "./types";
import { createRender } from "@humanspeak/svelte-render";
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
};
