<script lang="ts">
  import type { QueuedMessageItem } from "$lib/components/agents/hooks";
  import type { ConversationTodo } from "$lib/components/agents/model";
  import type { ReorderIntent } from "$lib/dnd/sortable";
  import type { QueuePauseReason } from "./queuePanelState";
  import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
  import ListPlusIcon from "@lucide/svelte/icons/list-plus";
  import { Button } from "@reintersect/ui";
  import { SvelteSet } from "svelte/reactivity";
  import { cmdOrCtrl } from "$lib/hooks/isMac.svelte";
  import QueuePanelView from "./QueuePanelView.svelte";

  const SEND_NOW_SETTLE_MS = 1400;
  const QUEUE_HINT = `Enter to queue · ${cmdOrCtrl}+Enter to send now`;

  interface ReorderSettle {
    readonly delayMs: number;
    readonly outcome: "apply" | "reject";
  }

  interface Props {
    queueItems?: readonly QueuedMessageItem[];
    todos?: readonly ConversationTodo[];
    pauseReason?: QueuePauseReason | null;
    showAvatars?: boolean;
    turnActive?: boolean;
    compact?: boolean;
    backdrop?: boolean;
    settle?: ReorderSettle;
    pendingIds?: readonly string[];
  }

  const {
    queueItems = [],
    todos = [],
    pauseReason = null,
    showAvatars = false,
    turnActive = true,
    compact = false,
    backdrop = false,
    settle,
    pendingIds = [],
  }: Props = $props();

  // svelte-ignore state_referenced_locally
  let items = $state([...queueItems]);
  // svelte-ignore state_referenced_locally
  const pending = new SvelteSet(pendingIds);

  const byPosition = (rows: QueuedMessageItem[]) =>
    rows.toSorted((a, b) => {
      if (a.position === b.position) return a.id.localeCompare(b.id);

      return a.position < b.position ? -1 : 1;
    });

  const handleRemove = (id: string) => {
    items = items.filter((item) => item.id !== id);
  };

  const handleSendNow = (id: string) => {
    items = items.map((item) => (item.id === id ? { ...item, status: "Claimed" } : item));
    setTimeout(() => handleRemove(id), SEND_NOW_SETTLE_MS);
  };

  const applyReorder = ({ id, position }: ReorderIntent) => {
    items = byPosition(items.map((item) => (item.id === id ? { ...item, position } : item)));
  };

  const handleDrop = (intent: ReorderIntent) => {
    if (settle === undefined) {
      applyReorder(intent);
      return;
    }

    pending.add(intent.id);
    setTimeout(() => {
      if (settle.outcome === "apply") applyReorder(intent);
      pending.delete(intent.id);
    }, settle.delayMs);
  };
</script>

<main class="bg-background text-foreground relative flex min-h-screen flex-col">
  {#if backdrop}
    <div class="absolute inset-0 overflow-hidden" aria-hidden="true">
      <div class="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-10 text-sm">
        <p class="bg-muted text-foreground ml-auto max-w-md rounded-2xl px-4 py-2">
          Walk me through what changed in the queue drain path and why the rows were getting stuck.
        </p>

        <div class="text-muted-foreground flex flex-col gap-3 leading-6">
          <p>
            The drain claims the head row, takes the conversation mutex, and schedules the next run.
            Before the fix, a worker restart could kill that run after the claim but before any
            finalizer ran, so the row stayed claimed forever and the panel kept showing it as
            sending even though the message had already landed in the transcript.
          </p>

          <p>
            Now the row is consumed inside the same transaction that writes its user message, so the
            moment the message exists the queue entry disappears. A separate probe notices a
            conversation whose stream id is set while the mutex is free, which can only mean the run
            died, and it clears the stale lifecycle so the queue can drain again. The sweeper cron
            backstops both paths every ten minutes, and a paused queue stays paused until the next
            successful reply clears the marker.
          </p>

          <p>
            Steering works differently: the message is persisted immediately and injected between
            tool calls, splitting the assistant reply into two messages so the transcript reads in
            the order things actually happened. The split happens inside one stream, so nothing
            reconnects and nothing is lost if you close the page mid-run.
          </p>
        </div>
      </div>
    </div>
  {/if}

  <div class="flex-1"></div>

  <div class="relative w-full px-3 pb-3 md:px-5 md:pb-5">
    <div class="mx-auto max-w-3xl">
      <QueuePanelView
        queueItems={items}
        {todos}
        {pauseReason}
        {showAvatars}
        {turnActive}
        canSteer
        {compact}
        isPendingFor={(id) => pending.has(id)}
        onRemove={handleRemove}
        onSendNow={handleSendNow}
        onDrop={handleDrop}
      />

      <div
        class="border-input bg-popover relative z-10 w-full rounded-3xl border p-0 shadow-xs bg-opacity-50 backdrop-blur-xl dark:backdrop-brightness-50 backdrop-saturate-150 border-opacity-75"
      >
        <div class="flex flex-col pt-1">
          <div class="min-h-[44px] px-4 pt-3 pb-2 text-base leading-[1.3]">
            <p class="text-muted-foreground">Ask anything</p>
          </div>

          <div class="mt-5 flex w-full items-center justify-between gap-2 px-3 pb-3">
            <div class="ml-auto flex min-w-0 items-center gap-2">
              <span class="text-muted-foreground px-2 text-sm">GPT-5</span>

              <Button
                size="icon"
                aria-label={turnActive ? "Queue message" : "Send message"}
                title={turnActive ? QUEUE_HINT : undefined}
                class="size-9 shrink-0 rounded-full"
              >
                {#if turnActive}
                  <ListPlusIcon class="h-[18px] w-[18px]" />
                {:else}
                  <ArrowUpIcon class="h-[18px] w-[18px]" />
                {/if}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</main>
