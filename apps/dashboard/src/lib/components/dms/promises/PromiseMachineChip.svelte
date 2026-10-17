<script lang="ts">
  import type { PromiseDoneChange, PromiseRemovedChange } from "./promiseMachine";
  import type { ChatPromise } from "./promises";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import PromiseWhy from "./PromiseWhy.svelte";
  import { PROMISE_CHIP_CLASS, PROMISE_GLYPHS } from "./promiseChipParts";
  import { promiseLabel } from "./promises";

  interface Props {
    promise: ChatPromise;
    change: PromiseDoneChange | PromiseRemovedChange;
    now: number;
    live?: boolean;
    onReopen?: () => void;
    onjump?: (messageId: string) => void;
  }

  const { promise, change, now, live = true, onReopen, onjump }: Props = $props();

  const label = $derived(promiseLabel(promise, now));
  const Glyph = $derived(PROMISE_GLYPHS[promise.state]);
  const undoable = $derived(promise.canReopen && onReopen !== undefined);
</script>

{#snippet content()}
  <Glyph class="size-3 shrink-0" aria-hidden="true" />
  <span class="sr-only">{m.dm_extras_promise_menu_label()}:</span>
  <span class="min-w-0 truncate">{label}</span>
{/snippet}

<span
  class={cn(PROMISE_CHIP_CLASS, "text-muted-foreground", undoable && "pr-1")}
  data-chat-promise={promise.id}
  data-promise-state={promise.state}
  data-promise-closed-by="reintersect"
>
  {#if live}
    <PromiseWhy
      text={promise.text}
      state={promise.state}
      dueAt={promise.dueAt}
      {change}
      {now}
      {onjump}
      class="rounded-full"
    >
      {@render content()}
    </PromiseWhy>
  {:else}
    <span class="inline-flex min-w-0 items-center gap-1">{@render content()}</span>
  {/if}

  {#if undoable}
    <span class="h-3 w-px shrink-0 bg-border" aria-hidden="true"></span>
    <button
      type="button"
      class="relative shrink-0 rounded-full px-1 font-medium text-foreground/80 transition-colors before:absolute before:-inset-y-1 before:inset-x-0 before:content-[''] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={m.dm_extras_promise_reopen_label()}
      data-promise-undo=""
      onclick={onReopen}
    >
      {m.common_actions_undo()}
    </button>
  {/if}
</span>
