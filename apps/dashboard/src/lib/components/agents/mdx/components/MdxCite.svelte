<script lang="ts">
  import { cn, HoverCard } from "@reintersect/ui";
  import { isAllowedAgentLink } from "$lib/components/agents/mdx/agentHrefPolicy";
  import { stringAttr } from "$lib/components/agents/mdx/attrs";
  import { getCitationContext } from "$lib/components/agents/mdx/citationContext";
  import {
    SOURCE_CHIP_CLASS,
    SOURCE_CHIP_FAVICON_CLASS,
  } from "$lib/components/agents/parts/webSearchSources";
  import { faviconUrl } from "$lib/favicon";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const citations = getCitationContext();

  const url = $derived(stringAttr(attributes.url));
  const hostname = $derived.by(() => {
    if (url === undefined || !isAllowedAgentLink(url)) return;

    try {
      return new URL(url).hostname;
    } catch {
      return;
    }
  });
  const citation = $derived(url === undefined ? undefined : citations?.().get(url));
  const published = $derived.by(() => {
    const parsed = new Date(citation?.publishedDate ?? "");

    return Number.isNaN(parsed.getTime())
      ? undefined
      : parsed.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  });

  let faviconFailed = $state(false);

  const CHIP = cn(SOURCE_CHIP_CLASS, "notiptap ml-0.5 max-w-[14rem] align-middle no-underline");
</script>

{#if url !== undefined && hostname !== undefined}
  <HoverCard.Root openDelay={200}>
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@const { role, ...triggerProps } = props}
        <a
          {...triggerProps}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          data-agent-citation
          class={CHIP}
        >
          {#if !faviconFailed}
            <img
              src={faviconUrl(hostname)}
              alt=""
              loading="lazy"
              class={SOURCE_CHIP_FAVICON_CLASS}
              onerror={() => (faviconFailed = true)}
            >
          {/if}
          <span class="min-w-0 truncate">{hostname}</span>
        </a>
      {/snippet}
    </HoverCard.Trigger>
    <HoverCard.Content class="w-72 text-sm">
      <p class="text-foreground font-medium">{citation?.title ?? hostname}</p>
      <p class="text-muted-foreground mt-1 truncate text-xs">
        {hostname}{published === undefined ? "" : ` · ${published}`}
      </p>
    </HoverCard.Content>
  </HoverCard.Root>
{/if}
