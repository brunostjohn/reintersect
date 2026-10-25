<script lang="ts">
  import type { ChatSystemEvent, ChatSystemRow } from "$lib/components/circleChat/types";
  import FolderInput from "@lucide/svelte/icons/folder-input";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import ChatCallFrame from "$lib/components/circleChat/chat/ChatCallFrame.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import MovePreviewList from "./MovePreviewList.svelte";
  import { useDmMoveFlow } from "./moveFlow.svelte";
  import { useDmMoveRequest } from "./moveRequestLookup.svelte";
  import {
    circleLabel,
    MOVE_CARD_PREVIEW_LINES,
    moveRequestState,
    requestPreviewLines,
  } from "./moveRequests";

  interface Props {
    row: ChatSystemRow;
    event: Extract<ChatSystemEvent, { kind: "moveRequest" }>;
    now?: number;
  }

  const { row, event, now }: Props = $props();

  const auth = useAuthContext();
  const move = useDmMoveFlow();
  const request = useDmMoveRequest(() => event.moveRequestId);
  const resolve = useZeroMutation(() => ({
    mutator: mutators.dm.resolveMove,
    errorMessage: m.dm_extras_move_resolve_failed(),
  }));

  const current = $derived(request.current);
  const state = $derived(
    current
      ? moveRequestState(current, { viewerId: auth.memberId, canAnswer: move?.enabled === true })
      : null,
  );
  const lines = $derived(requestPreviewLines(current?.preview, [row.author, event.counterpart]));
  const count = $derived(event.messageCount);

  const title = $derived(
    current?.team
      ? m.dm_extras_move_request_title({ count, circle: circleLabel(current.team) })
      : m.dm_extras_move_request_title_unknown({ count }),
  );

  const statusText = $derived.by(() => {
    if (request.missing) return m.dm_extras_move_request_unavailable();
    if (state === "needsYou") return m.dm_extras_move_request_needs_you();
    if (state === "moved") return m.dm_extras_move_request_moved();
    if (state === "declined") return m.dm_extras_move_request_declined();
    if (state === null) return "";
    if (state === "unanswerable") return m.dm_extras_move_request_waiting_unnamed();

    return m.dm_extras_move_request_waiting({ name: event.counterpart.shortName });
  });

  const answer = (approve: boolean) => {
    if (resolve.isPending) return;

    void resolve.mutate({
      id: event.moveRequestId,
      approve,
      postId: createId(),
      linkMessageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
      decidedAt: Date.now(),
    });
  };
</script>

{#snippet statusLine()}
  <span data-move-request-state={state ?? undefined}>{statusText}</span>
{/snippet}

{#snippet preview()}
  <MovePreviewList
    {lines}
    now={now ?? Date.now()}
    variant="compact"
    limit={MOVE_CARD_PREVIEW_LINES}
    total={count}
  />
{/snippet}

<ChatCallFrame
  callId={event.moveRequestId}
  author={row.author.name}
  at={row.createdAt}
  {title}
  icon={FolderInput}
  headline={current ? m.dm_extras_move_request_conversation({ title: current.title }) : null}
  status={statusText ? statusLine : undefined}
  children={lines.length > 0 ? preview : undefined}
>
  {#snippet action()}
    {#if state === "needsYou"}
      <div class="flex shrink-0 items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          class="h-7 text-muted-foreground hover:text-foreground"
          disabled={resolve.isPending}
          onclick={() => answer(false)}
        >
          {m.dm_extras_move_decline()}
        </Button>
        <Button size="sm" class="h-7" disabled={resolve.isPending} onclick={() => answer(true)}>
          {m.dm_extras_move_approve()}
        </Button>
      </div>
    {/if}
  {/snippet}
</ChatCallFrame>
