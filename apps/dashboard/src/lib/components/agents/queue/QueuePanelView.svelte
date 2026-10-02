<script lang="ts">
  import type { QueuedMessageItem } from "$lib/components/agents/hooks";
  import type { ConversationTodo } from "$lib/components/agents/model";
  import type { ReorderIntent } from "$lib/dnd/sortable";
  import type { QueuePauseReason } from "./queuePanelState";
  import CirclePauseIcon from "@lucide/svelte/icons/circle-pause";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Queue } from "@reintersect/ui";
  import { flip } from "svelte/animate";
  import { testIdProps } from "$lib/utils";
  import QueueMessageList from "./QueueMessageList.svelte";
  import QueuePanelSection from "./QueuePanelSection.svelte";
  import QueueTodoRow from "./QueueTodoRow.svelte";
  import { layoutMove, reveal } from "./queueMotion.svelte";
  import {
    QUEUE_PAUSE_HINTS,
    resolveQueuePanelPresence,
    sortTodosForDisplay,
  } from "./queuePanelState";

  interface Props {
    queueItems: readonly QueuedMessageItem[];
    todos: readonly ConversationTodo[];
    pauseReason: QueuePauseReason | null;
    showAvatars: boolean;
    turnActive: boolean;
    canSteer: boolean;
    compact: boolean;
    unavailable?: boolean;
    isPendingFor: (id: string) => boolean;
    onRemove: (id: string) => void;
    onSendNow: (id: string) => void;
    onDrop: (intent: ReorderIntent) => void;
    onResume?: () => void;
    onRetryQueue?: () => void;
  }

  const {
    queueItems,
    todos,
    pauseReason,
    showAvatars,
    turnActive,
    canSteer,
    compact,
    unavailable = false,
    isPendingFor,
    onRemove,
    onSendNow,
    onDrop,
    onResume,
    onRetryQueue,
  }: Props = $props();

  const presence = $derived(
    resolveQueuePanelPresence({
      queueCount: queueItems.length,
      todoCount: todos.length,
      compact,
      unavailable,
    }),
  );
  const displayTodos = $derived(sortTodosForDisplay(todos));

  const overflowFade =
    "[mask-image:linear-gradient(to_bottom,black_calc(100%-18px),transparent_calc(100%-4px))]";
</script>

{#snippet queueRows(heightCap: string, fade: boolean)}
  <Queue.List class={cn("mt-0.5 mb-0", fade && overflowFade)} contentClass="{heightCap} pr-2">
    <QueueMessageList
      items={queueItems}
      {showAvatars}
      {turnActive}
      {canSteer}
      {isPendingFor}
      {onRemove}
      {onSendNow}
      {onDrop}
    />
  </Queue.List>
{/snippet}

{#snippet todoRows(heightCap: string, fade: boolean)}
  <Queue.List class={cn("mt-0.5 mb-0", fade && overflowFade)} contentClass="{heightCap} pr-2">
    {#each displayTodos as todo (todo.id)}
      <li
        class="rounded-md"
        animate:flip={layoutMove()}
        transition:reveal
        {...testIdProps("agentQueueTodo")}
      >
        <QueueTodoRow {todo} {turnActive} />
      </li>
    {/each}
  </Queue.List>
{/snippet}

{#if presence.visible}
  <div
    class="@container border-muted-foreground/10 bg-muted/30 mx-6 rounded-t-2xl border border-b-0 px-2 pt-1 pb-1.5 backdrop-blur-lg"
    {...testIdProps("agentQueuePanel")}
  >
    {#if unavailable}
      <div
        class="text-muted-foreground flex items-center gap-2.5 px-2 pt-0.5 pb-1 text-[11px] leading-4"
        role="status"
        {...testIdProps("agentQueueUnavailable")}
      >
        <span class="flex size-4 shrink-0 items-center justify-center">
          <TriangleAlertIcon class="size-3" />
        </span>

        {m.agents_queue_unavailable()}

        {#if onRetryQueue !== undefined}
          <Button
            variant="ghost"
            size="sm"
            class="h-6 shrink-0 px-2 text-[11px]"
            onclick={onRetryQueue}
          >
            {m.common_actions_retry()}
          </Button>
        {/if}
      </div>
    {/if}

    {#if pauseReason !== null}
      <div
        class="text-muted-foreground flex items-center gap-2.5 px-2 pt-0.5 pb-1 text-[11px] leading-4"
        {...testIdProps("agentQueuePaused")}
      >
        <span class="flex size-4 shrink-0 items-center justify-center">
          <CirclePauseIcon class="size-3" />
        </span>

        {QUEUE_PAUSE_HINTS[pauseReason]}

        {#if onResume !== undefined}
          <Button
            variant="ghost"
            size="sm"
            class="ml-auto h-6 shrink-0 px-2 text-[11px]"
            onclick={onResume}
          >
            {m.agents_queue_resume()}
          </Button>
        {/if}
      </div>
    {/if}

    {#if presence.sectioned}
      {#key compact}
        {#if presence.showQueue}
          <QueuePanelSection
            count={queueItems.length}
            label={m.agents_queue_section_queued()}
            defaultOpen={!compact}
          >
            {@render queueRows("max-h-24", queueItems.length > 3)}
          </QueuePanelSection>
        {/if}

        {#if presence.showQueue && presence.showTodos}
          <hr class="border-muted-foreground/10 -mx-2 my-1.5 border-t">
        {/if}

        {#if presence.showTodos}
          <QueuePanelSection
            count={todos.length}
            label={m.agents_queue_section_todos()}
            defaultOpen={!compact}
          >
            {@render todoRows("max-h-24", todos.length > 3)}
          </QueuePanelSection>
        {/if}
      {/key}
    {:else if presence.showQueue}
      {@render queueRows("max-h-[7.75rem]", queueItems.length > 4)}
    {:else}
      {@render todoRows("max-h-[7.75rem]", todos.length > 4)}
    {/if}
  </div>
{/if}
