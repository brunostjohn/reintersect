<script module lang="ts">
  export const STATUS_WHY_OPEN_DELAY_MS = 700;

  const CARD_CLASS = [
    "w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75",
    "origin-[var(--bits-link-preview-content-transform-origin)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0",
    "motion-safe:data-[state=open]:zoom-in-95 motion-safe:data-[state=closed]:zoom-out-95 motion-safe:data-[side=bottom]:slide-in-from-top-2 motion-safe:data-[side=top]:slide-in-from-bottom-2",
  ].join(" ");
  const META_CLASS = "flex min-w-0 items-center gap-1 text-[11px] font-medium leading-4";
  const LONG_STATUS_LABEL = 32;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    CitedMessage,
    StatusChip as StatusChipModel,
  } from "$lib/components/circleChat/types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { cn, Drawer, HoverCard, useIsPhone, useTimestamp } from "@reintersect/ui";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import { statusChipLabel, statusSetterLabel } from "./statusLabel";

  interface Props {
    label: string;
    cited: CitedMessage | null;
    status?: StatusChipModel;
    open?: boolean;
    live?: boolean;
    side?: "top" | "bottom";
    align?: "start" | "center" | "end";
    onjump?: (messageId: string) => void;
    summary?: Snippet;
    trigger: Snippet<[Record<string, unknown>]>;
  }

  let {
    label,
    cited,
    status,
    open = $bindable(false),
    live = true,
    side = "bottom",
    align = "start",
    onjump,
    summary,
    trigger,
  }: Props = $props();

  const isPhone = useIsPhone();
  const changedAt = useTimestamp(() => ({
    time: new Date(status?.changedAt ?? 0),
    live: false,
    format: "compact",
  }));
  const citedAt = useTimestamp(() => ({
    time: new Date(cited?.at ?? 0),
    live: false,
    format: "compact",
  }));

  let opened = $state(false);

  const statusLabel = $derived(status ? statusChipLabel(status) : "");
  const contentMounted = $derived(live || open || opened);

  const markOpened = (next: boolean) => {
    if (next) opened = true;
  };
  const metaBelow = $derived(statusLabel.length > LONG_STATUS_LABEL);
</script>

{#snippet citedMessage(source: CitedMessage)}
  <figure class="flex min-w-0 flex-col gap-2">
    <blockquote
      class="line-clamp-4 border-l-2 border-border pl-2.5 text-[13px] leading-[1.45] text-foreground/90 [text-wrap:pretty]"
    >
      {source.snippet}
    </blockquote>

    <figcaption class="{META_CLASS} pl-3 text-muted-foreground">
      <ActorAvatar identity={source.author.identity} sizes="16px" class="size-4" />
      <span class="ml-0.5 truncate text-foreground/80">{source.author.name}</span>
      <span aria-hidden="true">·</span>
      <span class="shrink-0 tabular-nums">{citedAt.time}</span>

      {#if onjump}
        <button
          type="button"
          class="-my-1 ml-auto inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-foreground/80 transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onclick={() => onjump?.(source.messageId)}
        >
          {m.circle_chat_why_jump()}
          <ArrowUpRight class="size-3" aria-hidden="true" />
        </button>
      {/if}
    </figcaption>
  </figure>
{/snippet}

{#snippet card()}
  <div class="flex flex-col gap-3 p-3" data-status-why="">
    {#if summary}
      {@render summary()}
    {:else if status}
      <div
        class={cn(
          "flex min-w-0 gap-x-3 gap-y-1",
          metaBelow ? "flex-col" : "items-start justify-between",
        )}
      >
        <p
          class="flex min-w-0 items-start gap-1.5 text-[13px] font-medium leading-5 text-foreground"
        >
          <StatusIcon phase={status.phase} icon={status.icon} class="mt-[3px] size-3.5" />
          <span class="min-w-0 text-pretty break-words">{statusLabel}</span>
        </p>

        <p
          class={cn(
            META_CLASS,
            "text-muted-foreground",
            metaBelow ? "pl-5" : "mt-0.5 max-w-[60%] shrink-0",
          )}
        >
          <span class="truncate">{statusSetterLabel(status.setBy)}</span>
          <span aria-hidden="true">·</span>
          <span class="shrink-0 tabular-nums">{changedAt.time}</span>
        </p>
      </div>
    {:else}
      <p class="text-[11px] font-medium leading-4 text-muted-foreground">
        {m.circle_chat_machine_written()}
      </p>
    {/if}

    {#if cited}
      {@render citedMessage(cited)}
    {/if}
  </div>
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open fixed repositionInputs={false} onOpenChange={markOpened}>
    <Drawer.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </Drawer.Trigger>
    {#if contentMounted}
      <Drawer.Content class="max-h-[70dvh] overflow-clip">
        <Drawer.Title class="sr-only">{label}</Drawer.Title>
        <div class="overflow-y-auto px-2 pb-6 pt-2">{@render card()}</div>
      </Drawer.Content>
    {/if}
  </Drawer.Root>
{:else}
  <HoverCard.Root
    bind:open
    openDelay={STATUS_WHY_OPEN_DELAY_MS}
    closeDelay={120}
    onOpenChange={markOpened}
  >
    <HoverCard.Trigger>
      {#snippet child({ props })}
        {@render trigger(props)}
      {/snippet}
    </HoverCard.Trigger>
    {#if contentMounted}
      <HoverCard.Content
        class={CARD_CLASS}
        {align}
        {side}
        sideOffset={6}
        role="dialog"
        aria-label={label}
      >
        {@render card()}
      </HoverCard.Content>
    {/if}
  </HoverCard.Root>
{/if}
