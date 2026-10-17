<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import GlobeIcon from "@lucide/svelte/icons/globe";
  import PanelRight from "@lucide/svelte/icons/panel-right";
  import { stringAttr } from "@reintersect/agent-markdown-svelte";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { queries } from "@reintersect/zero";
  import { String } from "effect";
  import { isAllowedAgentLink } from "$lib/components/agents/mdx/agentHrefPolicy";
  import { getPreviewConversationContext } from "$lib/components/agents/mdx/previewContext";
  import { ROOT_PATH } from "$lib/components/agents/panel/browser/previewAddress";
  import { usePreviewNavigator } from "$lib/components/agents/panel/browser/previewNavigation";
  import { useZeroQuery } from "$lib/components/zero";
  import { PREVIEW_DOT_CLASS, previewPresentation, previewTone } from "./previewStatus";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const CARD_CLASS =
    "not-prose notiptap border-border/70 bg-muted/30 my-3 flex w-fit max-w-full items-center gap-3 rounded-xl border p-3 no-underline";

  const conversationId = getPreviewConversationContext()?.();
  const navigator = usePreviewNavigator();

  const url = $derived(stringAttr(attributes.url));
  const name = $derived(stringAttr(attributes.name) ?? m.agents_mdx_preview_default_name());
  const href = $derived(url !== undefined && isAllowedAgentLink(url) ? url : undefined);
  const previewUrl = $derived(href === undefined ? undefined : new URL(href));
  const host = $derived(previewUrl?.host);

  const previews = useZeroQuery(() =>
    conversationId !== undefined && previewUrl !== undefined
      ? queries.ai.codingPreviews({ conversationId })
      : undefined,
  );

  const row = $derived(
    (previews.current ?? []).find((preview) => preview.hostname === previewUrl?.hostname),
  );
  const presentation = $derived(previewPresentation({ row, loading: !previews.complete }));

  const opensInPanel = $derived(row !== undefined && (navigator?.canOpen(row.id) ?? false));
  const cardPath = $derived(
    previewUrl === undefined
      ? ROOT_PATH
      : `${previewUrl.pathname}${previewUrl.search}${previewUrl.hash}`,
  );

  const openInPanel = (event: MouseEvent) => {
    const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

    if (row === undefined || navigator === undefined || !opensInPanel) return;
    if (event.button !== 0 || modified) return;

    const opened = navigator.open({
      previewId: row.id,
      path: cardPath === ROOT_PATH ? undefined : cardPath,
      source: "card",
    });

    if (opened) event.preventDefault();
  };

  const status = $derived(
    presentation.kind === "link" || presentation.kind === "live"
      ? undefined
      : ({
          label: String.capitalize(presentation.kind),
          message: presentation.message,
          tone: previewTone(presentation),
        } as const),
  );
</script>

{#snippet statusPill(label: string, tone: "idle" | "live" | "working")}
  <span
    class="bg-background/70 text-muted-foreground inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] leading-4 font-medium"
  >
    <span class={cn("size-1.5 rounded-full", PREVIEW_DOT_CLASS[tone])} aria-hidden="true"></span>
    {label}
  </span>
{/snippet}

{#snippet identity(secondary: string | undefined, mode: "host" | "message")}
  <div class="bg-background/70 grid size-10 shrink-0 place-items-center rounded-xl">
    <GlobeIcon class="text-muted-foreground size-5" />
  </div>
  <div class="flex min-w-0 max-w-72 flex-col gap-0.5">
    <span class="truncate text-sm leading-5 font-medium">{name}</span>
    <span
      class={cn(
        "text-muted-foreground text-xs leading-4",
        mode === "host" ? "truncate" : "text-pretty",
      )}
      title={mode === "host" ? href : undefined}
      >{secondary}</span
    >
  </div>
{/snippet}

{#if href !== undefined && status === undefined}
  <a
    {href}
    target="_blank"
    rel="noopener noreferrer"
    class={cn(CARD_CLASS, "hover:bg-muted/60 transition-colors motion-reduce:transition-none")}
    onclick={openInPanel}
  >
    {@render identity(host, "host")}
    {#if presentation.kind === "live"}
      {@render statusPill("Live", "live")}
    {/if}
    {#if opensInPanel}
      <PanelRight class="text-muted-foreground size-4 shrink-0" />
    {:else}
      <ArrowUpRight class="text-muted-foreground size-4 shrink-0" />
    {/if}
  </a>
{:else if href !== undefined && status !== undefined}
  <div class={CARD_CLASS} title={href}>
    {@render identity(status.message, "message")}
    {@render statusPill(status.label, status.tone)}
  </div>
{:else if url !== undefined}
  <p>{name}</p>
{/if}
