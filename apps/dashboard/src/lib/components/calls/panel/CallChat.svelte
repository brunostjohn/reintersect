<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Attachment } from "svelte/attachments";
  import type {
    CallDoIt,
    CallViewerKind,
    CallChatMessage as Message,
  } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { recapCopy } from "@reintersect/recap-svelte/clipboard";
  import { cn } from "@reintersect/ui/utils";
  import { EndFollow, measureRow, RunesVirtualizer } from "@reintersect/zero-virtual-list";
  import { Array, Option, Order } from "effect";
  import { tick } from "svelte";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { sameAuthor } from "$lib/components/calls/room/callChat";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import CallChatComposer from "./CallChatComposer.svelte";
  import CallChatMessage from "./CallChatMessage.svelte";
  import CallChatSystemLine from "./CallChatSystemLine.svelte";
  import { callChatCopyOptions } from "./callChatCopy";
  import { useCallChatConversation } from "./callChatSurface.svelte";

  interface Props {
    messages: readonly Message[];
    viewer: CallViewerKind;
    selfIdentity: string;
    teamId?: string | null;
    onSend: (body: JSONContent) => void;
    onRetry: (id: string) => void;
    onReact: (messageId: string, emoji: string) => void;
    systemLines?: readonly CallDoIt[];
    disabled?: boolean;
    class?: string;
  }

  const {
    messages,
    viewer,
    selfIdentity,
    teamId = null,
    onSend,
    onRetry,
    onReact,
    systemLines = [],
    disabled = false,
    class: className,
  }: Props = $props();

  const callNoun = useCallNoun();

  const circleWritable = useCircleWritable();

  const GROUP_WINDOW_MS = 3 * 60_000;
  const ESTIMATED_ROW_PX = 44;

  const conversation = useCallChatConversation();

  let scroller = $state<HTMLDivElement>();
  let list = $state<HTMLOListElement>();

  type Row =
    | { readonly key: string; readonly message: Message; readonly showHeader: boolean }
    | { readonly key: string; readonly doIt: CallDoIt };

  const byStart = Order.mapInput(Order.number, ({ startedAt }: CallDoIt) => startedAt);

  const rows = $derived.by(() => {
    const lines = Array.sort(systemLines, byStart);
    const slotOf = (doIt: CallDoIt) =>
      Option.getOrElse(
        Array.findFirstIndex(messages, ({ createdAt }) => createdAt > doIt.startedAt),
        () => messages.length,
      );
    const linesAt = (slot: number) =>
      Array.map(
        Array.filter(lines, (doIt) => slotOf(doIt) === slot),
        (doIt): Row => ({ key: `doit:${doIt.echoId}`, doIt }),
      );

    return [
      ...messages.flatMap((message, index): Row[] => {
        const previous = messages[index - 1];
        const before = linesAt(index);
        const continues =
          before.length === 0 &&
          previous !== undefined &&
          sameAuthor(previous, message) &&
          message.createdAt - previous.createdAt < GROUP_WINDOW_MS;

        return [...before, { key: message.id, message, showHeader: !continues }];
      }),
      ...linesAt(messages.length),
    ];
  });

  const indexById = $derived(new Map(rows.map(({ key }, index) => [key, index])));
  const identity = $derived(viewer === "member" ? conversation() : undefined);

  const copyOptions = () => callChatCopyOptions({ identity, messages });

  const virtualizer = new RunesVirtualizer<HTMLDivElement, HTMLLIElement>(() => {
    const element = scroller;

    if (element === undefined) return null;

    return {
      count: rows.length,
      getScrollElement: () => element,
      estimateSize: () => ESTIMATED_ROW_PX,
      getItemKey: (index: number) => rows[index]?.key ?? index,
      overscan: 6,
      paddingEnd: 12,
    };
  });

  new EndFollow({
    getScrollElement: () => scroller ?? null,
    getListElement: () => list ?? null,
    ledger: () => virtualizer.ledger,
    enabled: () => true,
  });

  const attachments = new Map<string, Attachment<HTMLLIElement>>();

  const measureFor = (id: string) => {
    const cached = attachments.get(id);

    if (cached !== undefined) return cached;

    const attachment = measureRow(virtualizer, () => indexById.get(id) ?? -1);
    attachments.set(id, attachment);

    return attachment;
  };

  $effect(() => {
    for (const id of [...attachments.keys()]) {
      if (!indexById.has(id)) attachments.delete(id);
    }
  });

  const send = (body: JSONContent) => {
    onSend(body);
    void tick().then(() => virtualizer.scrollToIndex(rows.length - 1, { align: "end" }));
  };
</script>

<div class={cn("flex min-h-0 flex-1 flex-col", className)}>
  <div
    bind:this={scroller}
    {@attach recapCopy(copyOptions)}
    class="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
  >
    {#if rows.length === 0}
      <p class="px-6 pt-10 text-center text-[13px] text-muted-foreground text-balance">
        {m.calls_panel_chat_empty({ noun: callNoun() })}
      </p>
    {:else}
      <ol
        bind:this={list}
        aria-label={m.calls_panel_chat_label({ noun: callNoun() })}
        class="relative w-full"
        style:height="{virtualizer.totalSize}px"
      >
        {#each virtualizer.items as item (item.key)}
          {@const row = rows[item.index]}
          {#if row !== undefined}
            <li class="absolute inset-x-0" style:top="{item.start}px" {@attach measureFor(row.key)}>
              {#if "message" in row}
                <CallChatMessage
                  message={row.message}
                  {viewer}
                  {selfIdentity}
                  showHeader={row.showHeader}
                  quotable={identity !== undefined}
                  {teamId}
                  {onRetry}
                  {onReact}
                />
              {:else}
                <CallChatSystemLine doIt={row.doIt} />
              {/if}
            </li>
          {/if}
        {/each}
      </ol>
    {/if}
  </div>

  {#if circleWritable.current}
    <CallChatComposer {viewer} {teamId} onSend={send} {disabled} class="shrink-0 pt-2" />
  {/if}
</div>
