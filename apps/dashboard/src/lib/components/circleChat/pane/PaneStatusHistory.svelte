<script module lang="ts">
  export const PANE_POPOVER_CLASS =
    "w-[296px] max-w-[calc(100vw-2rem)] rounded-xl border-card-foreground/15 bg-primary-foreground p-1 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";
</script>

<script lang="ts">
  import type { StatusHistoryItem } from "$lib/components/circleChat/types";
  import type { PaneAgreement } from "./paneRows";
  import History from "@lucide/svelte/icons/history";
  import { m } from "@reintersect/copy/messages";
  import { Button, Popover, ReintersectMarkAvatar, Timestamp } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { Option } from "effect";
  import {
    statusCauseLabel,
    statusChipLabel,
    statusSetterLabel,
  } from "$lib/components/circleChat/primitives";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";
  import { agreedStatementFor, renewsAgreement } from "./paneRows";

  interface Props {
    history: ReadonlyArray<StatusHistoryItem>;
    agreement?: PaneAgreement | null;
    onjump: (messageId: string) => void;
  }

  const { history, agreement = null, onjump }: Props = $props();

  let open = $state(false);

  const jump = (messageId: string) => {
    open = false;
    onjump(messageId);
  };
</script>

{#snippet entry(item: StatusHistoryItem)}
  {@const renewed = renewsAgreement(item)}
  {@const statement = renewed ? agreedStatementFor(item, agreement) : null}
  {@const setBy = item.status.setBy}
  {@const cause = Option.getOrNull(statusCauseLabel(setBy))}
  {@const label = renewed ? m.circle_chat_pane_status_new_agreement() : statusChipLabel(item.status)}
  <span class="flex min-w-0 items-center gap-2">
    <PhaseGlyph phase={item.status.phase} />
    <span class="min-w-0 truncate text-[13px] font-medium leading-5 text-foreground" title={label}>
      {label}
    </span>
    <Timestamp
      size="xs"
      time={item.status.changedAt}
      format="compact"
      live={false}
      class="ml-auto shrink-0 text-[11px] tabular-nums text-muted-foreground sm:text-[11px]"
    />
  </span>
  <span
    class="flex min-w-0 items-center gap-1 pl-[22px] text-[11px] leading-4 text-muted-foreground"
    data-status-setter={setBy.kind}
  >
    {#if setBy.kind === "machine"}
      <ReintersectMarkAvatar class="size-4 shrink-0" />
    {:else if setBy.author}
      <ActorAvatar identity={setBy.author.identity} sizes="16px" class="size-4 shrink-0" />
    {/if}
    {#if cause}
      <span class="shrink-0">{m.common_labels_reintersect()}</span>
      <span aria-hidden="true">·</span>
      <span class="min-w-0 truncate">{cause}</span>
    {:else}
      <span class="shrink-0">{statusSetterLabel(setBy)}</span>
    {/if}
    {#if statement}
      <span aria-hidden="true">·</span>
      <span class="min-w-0 truncate">{statement}</span>
    {:else if item.status.why}
      <span aria-hidden="true">·</span>
      <span class="min-w-0 truncate">{item.status.why.snippet}</span>
    {/if}
  </span>
{/snippet}

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        class="size-7 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
        aria-label={m.circle_chat_pane_history_open()}
      >
        <History class="size-3.5" />
      </Button>
    {/snippet}
  </Popover.Trigger>

  <Popover.Content
    class={PANE_POPOVER_CLASS}
    align="start"
    sideOffset={6}
    aria-label={m.circle_chat_pane_history_label()}
  >
    <ol class="flex max-h-80 flex-col overflow-y-auto" data-circle-pane-history="">
      {#each history as item (item.id)}
        {@const why = item.status.why}
        <li>
          {#if why}
            <button
              type="button"
              class="flex w-full min-w-0 flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onclick={() => jump(why.messageId)}
            >
              {@render entry(item)}
            </button>
          {:else}
            <div class="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">{@render entry(item)}</div>
          {/if}
        </li>
      {/each}
    </ol>
  </Popover.Content>
</Popover.Root>
