<script lang="ts">
  import type { ChatSystemEvent, ChatSystemRow } from "$lib/components/circleChat/types";
  import CornerUpRight from "@lucide/svelte/icons/corner-up-right";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath } from "@reintersect/effect/schema";
  import { Timestamp } from "@reintersect/ui";
  import ChatRowFlash from "$lib/components/circleChat/chat/ChatRowFlash.svelte";
  import { useDmMoveRequest } from "./moveRequestLookup.svelte";
  import { circleLabel } from "./moveRequests";

  interface Props {
    row: ChatSystemRow;
    event: Extract<ChatSystemEvent, { kind: "moveLink" }>;
  }

  const { row, event }: Props = $props();

  const request = useDmMoveRequest(() => event.moveRequestId);

  const team = $derived(request.current?.team);
  const count = $derived(event.messageCount);
  const text = $derived(
    team
      ? m.dm_extras_move_link_text({ count, circle: circleLabel(team) })
      : m.dm_extras_move_link_text_unknown({ count }),
  );
  const href = $derived(
    team ? conversationPath({ postId: event.postId, teamSlug: team.slug }) : null,
  );
</script>

<div class="relative isolate px-4 pb-0.5 pt-2" data-chat-move-link={event.moveRequestId}>
  <ChatRowFlash />

  <div class="flex min-w-0 items-start gap-3">
    <div class="flex h-5 w-8 shrink-0 items-center justify-center">
      <CornerUpRight class="size-4 text-muted-foreground" aria-hidden="true" />
    </div>

    <p class="min-w-0 flex-1 text-pretty text-[13px] leading-5 text-muted-foreground">
      {text}
      {#if href}
        <a
          {href}
          class="ms-1 rounded-sm font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.dm_extras_move_link_open()}
        </a>
      {/if}
    </p>

    <div class="flex h-5 shrink-0 items-center">
      <Timestamp size="xs" time={row.createdAt} variant="timeOfDay" live={false} />
    </div>
  </div>
</div>
