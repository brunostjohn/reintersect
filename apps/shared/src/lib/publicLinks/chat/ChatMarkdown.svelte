<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    AGENT_MARKDOWN_CLASS,
    AGENT_MARKDOWN_EXTENSIONS,
    AGENT_MARKDOWN_THEME,
    AGENT_MERMAID_THEME_VARIABLES,
    MarkdownParser,
  } from "@reintersect/agent-markdown-svelte";
  import { cn } from "@reintersect/ui/utils";
  import { mode } from "mode-watcher";
  import { Streamdown, shadcnTheme } from "svelte-streamdown";
  import StreamdownMath from "svelte-streamdown/math";
  import StreamdownMermaid from "svelte-streamdown/mermaid";
  import { PUBLIC_MDX_COMPONENTS } from "./mdxRegistry";
  import PublicCodeBlock from "./PublicCodeBlock.svelte";

  const ALLOWED_PREFIXES = ["https://", "mailto:"];

  const IMAGE_PREFIXES = ["https://"];

  const LINK_CLASS = cn(shadcnTheme.link.base, AGENT_MARKDOWN_THEME.link.base);

  interface Props {
    content: string;
    class?: string;
  }

  interface LinkProps {
    href?: string | null;
    title?: string | null;
    children: Snippet;
  }

  const { content, class: className }: Props = $props();

  const blocks = $derived(new MarkdownParser().parse(content).changes.map(({ tokens }) => tokens));

  const mermaidConfig = $derived({
    theme: "base" as const,
    themeVariables: AGENT_MERMAID_THEME_VARIABLES[mode.current === "dark" ? "dark" : "light"],
  });
</script>

<Streamdown
  {content}
  parsedBlocks={blocks}
  baseTheme="shadcn"
  theme={AGENT_MARKDOWN_THEME}
  components={{ code: PublicCodeBlock, mermaid: StreamdownMermaid, math: StreamdownMath }}
  extensions={AGENT_MARKDOWN_EXTENSIONS}
  mdxComponents={PUBLIC_MDX_COMPONENTS}
  {mermaidConfig}
  allowedImagePrefixes={IMAGE_PREFIXES}
  allowedLinkPrefixes={ALLOWED_PREFIXES}
  class={cn(AGENT_MARKDOWN_CLASS, className)}
  static
>
  {#snippet link({ href, title, children }: LinkProps)}
    {#if href}
      <a
        {href}
        title={title ?? undefined}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        class={LINK_CLASS}
      >
        {@render children()}
      </a>
    {:else}
      {@render children()}
    {/if}
  {/snippet}
</Streamdown>
