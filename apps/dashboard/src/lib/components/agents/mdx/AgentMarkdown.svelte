<script lang="ts">
  import type { StreamdownProps } from "svelte-streamdown";
  import { cn } from "@reintersect/ui";
  import { mode } from "mode-watcher";
  import { Streamdown } from "svelte-streamdown";
  import Math from "svelte-streamdown/math";
  import Mermaid from "svelte-streamdown/mermaid";
  import AgentCodeBlock from "$lib/components/agents/parts/AgentCodeBlock.svelte";
  import { API_URL } from "$lib/constants";
  import { AGENT_LINK_PREFIXES } from "./agentHrefPolicy";
  import {
    AGENT_MARKDOWN_CLASS,
    AGENT_MARKDOWN_THEME,
    AGENT_MERMAID_THEME_VARIABLES,
  } from "./agentMarkdown";
  import { AGENT_MARKDOWN_EXTENSIONS } from "./inlineTagExtension";
  import { AGENT_MDX_COMPONENTS } from "./registry";

  interface Props {
    content: string;
    class?: string;
    animation?: StreamdownProps["animation"];
  }

  const { content, class: className, animation }: Props = $props();

  const imagePrefixes = [API_URL, "https://"];

  const mermaidConfig = $derived({
    theme: "base" as const,
    themeVariables: AGENT_MERMAID_THEME_VARIABLES[mode.current === "dark" ? "dark" : "light"],
  });
</script>

<Streamdown
  {content}
  baseTheme="shadcn"
  theme={AGENT_MARKDOWN_THEME}
  components={{ code: AgentCodeBlock, mermaid: Mermaid, math: Math }}
  extensions={AGENT_MARKDOWN_EXTENSIONS}
  mdxComponents={AGENT_MDX_COMPONENTS}
  {mermaidConfig}
  allowedImagePrefixes={imagePrefixes}
  allowedLinkPrefixes={AGENT_LINK_PREFIXES}
  class={cn(AGENT_MARKDOWN_CLASS, className)}
  {animation}
>
  {#snippet mdx({ children })}
    {@render children()}
  {/snippet}
</Streamdown>
