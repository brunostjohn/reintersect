<script lang="ts">
  import type { DraftThread } from "./types";
  import MessageSquareLock from "@lucide/svelte/icons/message-square-lock";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";
  import { shortDate } from "./evidenceCopy";
  import { ROW_ACTION_CLASS } from "./rowStyles";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    thread: DraftThread;
  }

  const { thread }: Props = $props();

  const workbench = useWorkbench();
  const { ui, actions } = workbench;

  const channel = $derived(thread.channel);
  const included = $derived(Option.isSome(thread.circle));
  const people = $derived(channel.memberSourceIds.length);
  const status = $derived.by(() => {
    if (!included) return m.chat_import_private_thread_left_out();

    return people > 0
      ? m.chat_import_private_thread_circle({ count: people })
      : m.chat_import_private_thread_circle_unknown();
  });
  const meta = $derived(
    Array.getSomes([
      Option.map(thread.parent, (parent) =>
        m.chat_import_private_thread_in_channel({ channel: parent }),
      ),
      Option.map(Option.fromNullable(channel.newestMessageAt), (at) =>
        m.chat_import_channel_last_message({ date: shortDate(at) }),
      ),
    ]).join(" · "),
  );

  const toggle = (event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
    ui.focus.keep(event.currentTarget);
    if (included) actions.leaveThreadOut(channel.id);
    else actions.bringThreadOver(channel.id);
  };
</script>

<div
  class={cn(
    "grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-md px-3 py-2 text-[13px] leading-5 transition-colors duration-150 ease-out",
    included ? "bg-muted/40" : "hover:bg-muted/40 focus-within:bg-muted/40",
  )}
  data-thread-included={included || undefined}
>
  <MessageSquareLock
    class={cn("size-3.5 shrink-0", included ? "text-foreground" : "text-muted-foreground")}
    aria-hidden="true"
  />
  <span class="flex min-w-0 items-baseline gap-2">
    <span class="truncate">{channel.name}</span>
    {#if meta}
      <span class="hidden min-w-0 shrink truncate text-xs text-muted-foreground @xl/rows:block">
        {meta}
      </span>
    {/if}
  </span>

  {#if workbench.editable}
    <button
      type="button"
      class={cn(ROW_ACTION_CLASS, "row-span-2 @xl/rows:row-span-1")}
      aria-label={included
        ? m.chat_import_private_thread_leave_out_label({ thread: channel.name })
        : m.chat_import_private_thread_bring_over_label({ thread: channel.name })}
      onclick={toggle}
    >
      {included ? m.chat_import_private_thread_leave_out() : m.chat_import_private_thread_bring_over()}
    </button>
  {:else}
    <span></span>
  {/if}

  <span
    class={cn(
      "col-start-2 min-w-0 text-pretty text-xs leading-[1.35]",
      included ? "text-foreground/80" : "text-muted-foreground",
    )}
  >
    {status}
    {#if meta}
      <span class="@xl/rows:hidden">
        <span aria-hidden="true">·</span>
        {meta}
      </span>
    {/if}
  </span>
</div>
