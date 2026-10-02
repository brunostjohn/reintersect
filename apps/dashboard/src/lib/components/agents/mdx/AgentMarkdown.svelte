<script lang="ts">
  import type { StreamdownProps } from "svelte-streamdown";
  import { cn } from "@reintersect/ui";
  import { mode } from "mode-watcher";
  import { onDestroy, untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { Streamdown } from "svelte-streamdown";
  import Math from "svelte-streamdown/math";
  import Mermaid from "svelte-streamdown/mermaid";
  import AgentCodeBlock from "$lib/components/agents/parts/AgentCodeBlock.svelte";
  import { API_URL } from "$lib/constants";
  import AgentExternalLink from "./AgentExternalLink.svelte";
  import { AGENT_LINK_PREFIXES } from "./agentHrefPolicy";
  import {
    AGENT_MARKDOWN_CLASS,
    AGENT_MARKDOWN_THEME,
    AGENT_MERMAID_THEME_VARIABLES,
  } from "./agentMarkdown";
  import { AGENT_MARKDOWN_EXTENSIONS } from "./inlineTagExtension";
  import { MarkdownRenderer } from "./markdownRenderer.svelte";
  import { AGENT_MARKDOWN_MDX_COMPONENTS } from "./registry";

  interface Props {
    content: string;
    class?: string;
    animation?: StreamdownProps["animation"];
    streaming?: boolean;
  }

  const { content, class: className, animation, streaming = false }: Props = $props();

  const streamAnimation = $derived(
    animation === undefined
      ? undefined
      : { ...animation, enabled: animation.enabled === true && !prefersReducedMotion.current },
  );

  const renderer = untrack(() => new MarkdownRenderer(content));
  const imagePrefixes = [API_URL, "https://"];

  $effect(() => {
    const source = content;

    untrack(() => renderer.update(source));
  });

  onDestroy(() => renderer.dispose());

  const mermaidConfig = $derived({
    theme: "base" as const,
    themeVariables: AGENT_MERMAID_THEME_VARIABLES[mode.current === "dark" ? "dark" : "light"],
  });
</script>

{#if renderer.fallback}
  <div class={cn(AGENT_MARKDOWN_CLASS, "whitespace-pre-wrap", className)}>{content}</div>
{:else}
  <Streamdown
    {content}
    parsedBlocks={renderer.blocks}
    baseTheme="shadcn"
    theme={AGENT_MARKDOWN_THEME}
    components={{ code: AgentCodeBlock, mermaid: Mermaid, math: Math }}
    extensions={AGENT_MARKDOWN_EXTENSIONS}
    mdxComponents={AGENT_MARKDOWN_MDX_COMPONENTS}
    {mermaidConfig}
    allowedImagePrefixes={imagePrefixes}
    allowedLinkPrefixes={AGENT_LINK_PREFIXES}
    class={cn(AGENT_MARKDOWN_CLASS, className)}
    animation={streamAnimation}
    static={!streaming}
  >
    {#snippet link(props)}
      <AgentExternalLink {...props} />
    {/snippet}
    {#snippet mdx({ children })}
      {@render children()}
    {/snippet}
  </Streamdown>
{/if}
