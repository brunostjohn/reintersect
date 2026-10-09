import type { AgentMdxComponent } from "@reintersect/agent-markdown-svelte";
import { AGENT_MDX_PURE_COMPONENTS } from "@reintersect/agent-markdown-svelte";
import PublicMdxCite from "./PublicMdxCite.svelte";
import PublicMdxGallery from "./PublicMdxGallery.svelte";
import PublicMdxImage from "./PublicMdxImage.svelte";
import PublicMdxMention from "./PublicMdxMention.svelte";
import PublicMdxVideo from "./PublicMdxVideo.svelte";

export const PUBLIC_MDX_COMPONENTS = {
  ...AGENT_MDX_PURE_COMPONENTS,
  Mention: PublicMdxMention,
  Cite: PublicMdxCite,
  Image: PublicMdxImage,
  Gallery: PublicMdxGallery,
  Video: PublicMdxVideo,
} satisfies Readonly<Record<string, AgentMdxComponent>>;
