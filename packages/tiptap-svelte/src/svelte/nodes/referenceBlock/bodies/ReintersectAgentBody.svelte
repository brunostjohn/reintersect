<script lang="ts">
  import type { ReintersectConversationData } from "#svelte/nodes/externalReference/types.ts";
  import { m } from "@reintersect/copy/messages";
  import BlobatarAvatar from "@reintersect/ui/components/BlobatarAvatar";
  import { useTimestamp } from "@reintersect/ui/useTimestamp";
  import { REFERENCE_BODY_LINE_CLASS } from "#svelte/nodes/externalReference/visual.ts";

  interface Props {
    id: string;
    conversation: ReintersectConversationData;
    summary: string | undefined;
  }

  const { id, conversation, summary }: Props = $props();

  const lastActivity = useTimestamp(() => ({
    time: new Date(conversation.lastMessageAt ?? 0),
    live: false,
  }));
</script>

<div class="flex min-w-0 items-center gap-2.5">
  <BlobatarAvatar {id} animate="hover" class="size-6 shrink-0 [&_svg]:!size-full" />
  <div class="min-w-0 flex-1">
    {#if summary}
      <p class="truncate text-[13px] leading-[1.4] text-foreground/85">{summary}</p>
    {/if}
    <p class="truncate {REFERENCE_BODY_LINE_CLASS} tabular-nums">
      {m.editor_references_last_activity({ time: lastActivity.time })}
    </p>
  </div>
</div>
