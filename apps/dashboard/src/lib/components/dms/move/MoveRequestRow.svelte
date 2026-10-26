<script lang="ts">
  import type { ChatSystemEvent, ChatSystemRow } from "$lib/components/circleChat/types";
  import Check from "@lucide/svelte/icons/check";
  import FolderInput from "@lucide/svelte/icons/folder-input";
  import X from "@lucide/svelte/icons/x";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import {
    ACTIVITY_CTA_PRIMARY,
    ACTIVITY_CTA_SECONDARY,
  } from "$lib/components/activity/activityCta";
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
  const hasDetail = $derived(
    lines.length > 0 || state === "needsYou" || state === "moved" || state === "declined",
  );

  const title = $derived(
    current?.team
      ? m.dm_extras_move_request_title({ count, circle: circleLabel(current.team) })
      : m.dm_extras_move_request_title_unknown({ count }),
  );

  const statusText = $derived.by(() => {
    if (request.missing) return m.dm_extras_move_request_unavailable();
    if (state === "needsYou") return m.dm_extras_move_request_needs_you();
    if (state === null || state === "moved" || state === "declined") return "";
    if (state === "unanswerable") return m.dm_extras_move_request_waiting_unnamed();

    return m.dm_extras_move_request_waiting({ name: event.counterpart.shortName });
  });

  const movedTo = $derived(
    state === "moved" && current?.team && current.postId
      ? conversationPath({ teamSlug: current.team.slug, postId: current.postId })
      : null,
  );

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

{#snippet detail()}
  {#if lines.length > 0}
    <MovePreviewList
      {lines}
      now={now ?? Date.now()}
      variant="compact"
      limit={MOVE_CARD_PREVIEW_LINES}
      total={count}
    />
  {/if}
  {#if state === "needsYou"}
    <div
      class="mt-3 flex flex-wrap items-center justify-end gap-2 max-[24rem]:[&>*]:flex-1"
      data-move-request-actions=""
    >
      <Button
        variant="outline"
        size="sm"
        class={ACTIVITY_CTA_SECONDARY}
        disabled={resolve.isPending}
        onclick={() => answer(false)}
      >
        {m.dm_extras_move_decline()}
      </Button>
      <Button
        size="sm"
        class={ACTIVITY_CTA_PRIMARY}
        disabled={resolve.isPending}
        onclick={() => answer(true)}
      >
        {m.dm_extras_move_approve()}
      </Button>
    </div>
  {:else if state === "moved" || state === "declined"}
    <p
      class="mt-3 flex items-center gap-2 text-[13px] leading-5 text-foreground"
      role="status"
      data-move-request-resolved={state}
    >
      {#if state === "declined"}
        <X class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {m.dm_extras_move_request_declined()}
      {:else}
        <Check class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span class="min-w-0">
          {m.dm_extras_move_request_moved()}
          {#if movedTo && current?.team}
            <span aria-hidden="true"> · </span
            ><a
              href={movedTo}
              class="font-medium underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >{m.activity_move_approved_to({ circle: circleLabel(current.team) })}</a
            >
          {/if}
        </span>
      {/if}
    </p>
  {/if}
{/snippet}

<ChatCallFrame
  callId={event.moveRequestId}
  author={row.author.name}
  at={row.createdAt}
  {title}
  icon={FolderInput}
  headline={current ? m.dm_extras_move_request_conversation({ title: current.title }) : null}
  status={statusText ? statusLine : undefined}
  children={hasDetail ? detail : undefined}
/>
