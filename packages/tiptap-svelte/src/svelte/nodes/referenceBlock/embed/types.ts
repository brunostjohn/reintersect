import type { EmbedTarget, IframeEmbedTarget } from "@reintersect/effect/schema/embeds";
import type { Snippet } from "svelte";

export type VideoEmbedTarget = Extract<
  EmbedTarget,
  { readonly _tag: "youtube" | "loom" | "screenStudio" }
>;

export type AudioEmbedTarget = Extract<
  IframeEmbedTarget,
  { readonly _tag: "spotify" | "appleMusic" }
>;

export type SocialEmbedTarget = Extract<IframeEmbedTarget, { readonly _tag: "x" | "instagram" }>;

export type EmbedSkeletonLayout = "player" | "post";

export type EmbedMenu = Snippet<[triggerClass: string | undefined]>;

export type EmbedVideoPhase = "poster" | "loading" | "playing" | "failed";

export type ScreenStudioMedia = "video" | "poster";

export interface ScreenStudioMediaOptions {
  readonly id: string;
  readonly media: ScreenStudioMedia;
}

export interface EmbedMediaUrls {
  readonly screenStudio: (options: ScreenStudioMediaOptions) => string | undefined;
}

export interface EmbedMessage {
  readonly origin: string;
  readonly source: unknown;
  readonly data: unknown;
}
