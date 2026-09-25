<script lang="ts">
  import type { ConversationTodo } from "$lib/components/agents/model";
  import { m } from "@reintersect/copy/messages";
  import { Queue, Shimmer } from "@reintersect/ui";

  interface Props {
    todo: ConversationTodo;
    turnActive: boolean;
  }

  const { todo, turnActive }: Props = $props();

  const completed = $derived(todo.status === "completed");
  const inProgress = $derived(todo.status === "in_progress");
  const statusLabel = $derived.by(() => {
    if (completed) return m.common_actions_done();
    if (inProgress) return m.agents_queue_todo_in_progress();

    return m.agents_queue_todo_pending();
  });
</script>

<div
  class="flex flex-col justify-center gap-0 px-2 py-1 text-sm"
  data-status={todo.status}
  aria-current={inProgress ? "step" : undefined}
>
  <span class="flex items-center gap-2.5">
    <span class="flex size-4 shrink-0 items-center justify-center">
      <Queue.ItemIndicator {completed} {inProgress} class="mt-0 shrink-0">
        <span class="sr-only">{statusLabel}.</span>
      </Queue.ItemIndicator>
    </span>

    {#if inProgress && turnActive}
      <Shimmer class="min-w-0 grow text-[13px] leading-5">{todo.title}</Shimmer>
    {:else}
      <Queue.ItemContent {completed} class="text-[13px] leading-5">{todo.title}</Queue.ItemContent>
    {/if}
  </span>

  {#if todo.description !== undefined}
    <Queue.ItemDescription {completed} class="ml-[26px] text-[11px] leading-4">
      {todo.description}
    </Queue.ItemDescription>
  {/if}
</div>
