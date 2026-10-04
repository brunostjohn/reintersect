<script lang="ts">
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import { m } from "@reintersect/copy/messages";
  import BlobatarAvatar from "@reintersect/ui/components/BlobatarAvatar";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";

  interface Props {
    id: string;
    title: string;
    ownerName: string;
    messageCount: number;
    lastMessageAt?: number | null;
    sharedLabel?: string | null;
    href?: string;
  }

  const { id, title, ownerName, messageCount, lastMessageAt, sharedLabel, href }: Props = $props();

  const timestamp = useTimestamp(() => ({ time: new Date(lastMessageAt ?? 0), live: false }));
  const messageLabel = $derived(m.common_counts_messages({ count: messageCount }));
</script>

<div class="flex min-w-0 flex-col gap-2.5 px-4 py-3.5">
  <div class="flex min-w-0 items-center gap-2.5">
    <BlobatarAvatar {id} animate="hover" class="size-8 shrink-0" />
    <div class="min-w-0">
      <p class="truncate text-sm font-medium leading-tight text-foreground">{title}</p>
      <p class="mt-1 truncate text-xs leading-tight text-muted-foreground">
        {m.mentions_agent_conversation_card_started_by({ ownerName })}
      </p>
    </div>
  </div>

  <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
    <span class="inline-flex items-center gap-1">
      <MessagesSquare class="size-3" aria-hidden="true" />
      {messageLabel}
    </span>
    {#if lastMessageAt != null}
      <span class="select-none whitespace-nowrap tabular-nums">{timestamp.time}</span>
    {/if}
    {#if sharedLabel}
      <span class="min-w-0 truncate">{sharedLabel}</span>
    {/if}
  </div>

  {#if href}
    <a
      {href}
      class="mt-0.5 flex min-h-9 w-full items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white no-underline transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
    >
      {m.mentions_agent_conversation_card_open()}
    </a>
  {/if}
</div>
