import type { JSONContent } from "@tiptap/core";
import type { MarkProps, NodeProps } from "@tiptap/static-renderer/json/react";
import type { ReactNode } from "react";
import type { AgentBlockAttrs } from "#isomorphic/agentBlock/attrs.ts";
import type { ExternalReferenceAttrs } from "#isomorphic/externalReference/attrs.ts";
import type { IntegrationBlockAttrs } from "#isomorphic/integrationBlock/attrs.ts";
import type { MentionNodeAttrs } from "#isomorphic/mention/types.ts";
import type { PollAttrs } from "#isomorphic/poll/attrs.ts";
import type { ProvenanceSource } from "#isomorphic/provenance/attrs.ts";
import type {
  QuoteCallMessageSource,
  QuoteCallSource,
  QuoteCallSummarySource,
  QuoteConversationSource,
  QuoteSource,
} from "#isomorphic/quote/attrs.ts";
import type { VideoAttrs, VideoMomentAttrs } from "#isomorphic/video/attrs.ts";

export type JSONMark = NonNullable<JSONContent["marks"]>[number];

export interface RenderableJSONContent extends Omit<JSONContent, "content" | "type"> {
  type: string;
  content?: RenderableJSONContent[];
}

export type NodeRendererProps = NodeProps<RenderableJSONContent, ReactNode | ReactNode[]>;
export type MarkRendererProps = MarkProps<JSONMark, ReactNode | ReactNode[], RenderableJSONContent>;

export interface ImageNodeAttrs {
  src: string | null;
  alt: string | null;
  title: string | null;
  id: string | null;
  width: number | null;
  height: number | null;
  blurhash: string | null;
}

export interface FileNodeAttrs {
  id: string | null;
  title: string | null;
  size: number | null;
  type: string | null;
  file: string | null;
}

export type CallQuoteSource = QuoteCallSource | QuoteCallMessageSource | QuoteCallSummarySource;

export type TiptapContentSurface = "page" | "thread";

export type PressGuard = <Args extends ReadonlyArray<unknown>>(
  onPress: (...args: Args) => void,
) => (...args: Args) => void;

export interface TiptapContentOptions {
  assetBaseUrl?: string;
  assetHeaders?: Record<string, string>;
  onOpenLink?: (href: string) => void;
  onPressImage?: (attrs: ImageNodeAttrs) => void;
  onPressFile?: (attrs: FileNodeAttrs) => void;
  onPressMention?: (attrs: MentionNodeAttrs) => void;
  onPressVideo?: (attrs: VideoAttrs) => void;
  onPressVideoMoment?: (attrs: VideoMomentAttrs) => void;
  onPressQuoteSource?: (source: QuoteSource) => void;
  onPressProvenance?: (sources: readonly ProvenanceSource[]) => void;
  onPressTextReaction?: (key: string) => void;
  guardPress?: PressGuard;
  resolveCustomEmoji?: (id: string) => string | undefined;
  highlightMemberId?: string;
  surface?: TiptapContentSurface;
  renderPoll?: (attrs: PollAttrs) => ReactNode;
  renderAgentBlock?: (attrs: AgentBlockAttrs) => ReactNode;
  renderIntegrationBlock?: (attrs: IntegrationBlockAttrs) => ReactNode;
  renderCallQuoteSource?: (source: CallQuoteSource) => ReactNode;
  renderConversationQuoteSource?: (source: QuoteConversationSource) => ReactNode;
  renderMention?: (attrs: MentionNodeAttrs) => ReactNode;
  renderReferenceIcon?: (attrs: ExternalReferenceAttrs, size: number) => ReactNode;
  renderReferenceBlock?: (attrs: ExternalReferenceAttrs) => ReactNode;
  renderReferenceChip?: (attrs: ExternalReferenceAttrs) => ReactNode;
}
