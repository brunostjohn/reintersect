<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import FolderInput from "@lucide/svelte/icons/folder-input";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { memberAuthor } from "$lib/components/circleChat/rowLabels";
  import { dmChatRows } from "$lib/components/dms/chatRows";
  import MovePreviewList from "$lib/components/dms/move/MovePreviewList.svelte";
  import {
    circleLabel,
    MOVE_CARD_PREVIEW_LINES,
    moveRequestState,
    requestPreviewLines,
  } from "$lib/components/dms/move/moveRequests";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import ActivityCtaFact from "./ActivityCtaFact.svelte";
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivityFace from "./ActivityFace.svelte";
  import ActivitySource from "./ActivitySource.svelte";
  import ActivitySourceMessages from "./ActivitySourceMessages.svelte";
  import { untitledLabel } from "./activityReasons";
  import { sourceMessagesOfRows } from "./activitySource";

  interface Props {
    entry: ActivityEntry;
    slots: HeaderSlots;
  }

  const { entry, slots }: Props = $props();

  const now = Date.now();

  const auth = useAuthContext();
  const requestQuery = useZeroQuery(() => queries.dmExtras.moveRequest({ id: entry.subjectId }));
  const resolve = useZeroMutation(() => ({
    mutator: mutators.dm.resolveMove,
    errorMessage: m.dm_extras_move_resolve_failed(),
  }));

  const request = $derived(requestQuery.current);
  const asker = $derived(entry.actor);
  const state = $derived(
    request ? moveRequestState(request, { viewerId: auth.memberId, canAnswer: true }) : null,
  );
  const requester = $derived(
    request
      ? memberAuthor(request.requester, {
          memberId: request.requesterMemberId,
          viewerId: auth.memberId,
        })
      : null,
  );
  const viewer = $derived(memberAuthor(null, { memberId: auth.memberId, viewerId: auth.memberId }));
  const lines = $derived(
    requestPreviewLines(request?.preview, requester ? [requester, viewer] : [viewer]),
  );
  const partnerId = $derived.by(() => {
    if (!request) return null;

    return request.requesterMemberId === auth.memberId
      ? request.partnerMemberId
      : request.requesterMemberId;
  });
  const messagesQuery = useZeroQuery(() =>
    request && partnerId
      ? queries.people.messagesByIds({ personId: partnerId, messageIds: [...request.messageIds] })
      : undefined,
  );
  const messages = $derived(
    sourceMessagesOfRows(dmChatRows(messagesQuery.current ?? [], { viewerId: auth.memberId })),
  );
  const sourceState = $derived.by(() => {
    if (messages.length > 0 || lines.length > 0) return "ready";

    return messagesQuery.complete ? "unavailable" : "loading";
  });
  const count = $derived(request?.messageIds.length ?? 0);
  const status = $derived.by(() => {
    if (request) return "ready";
    if (requestQuery.error !== undefined) return "failed";

    return requestQuery.complete ? "missing" : "loading";
  });
  const handled = $derived.by(() => {
    if (state === "moved") return m.dm_extras_move_request_moved();
    if (state === "declined") return m.dm_extras_move_request_declined();
    if (state === "waiting" || state === "unanswerable")
      return m.dm_extras_move_request_waiting_unnamed();

    return null;
  });

  const answer = (approve: boolean) => {
    if (resolve.isPending) return;

    void resolve.mutate({
      id: entry.subjectId,
      approve,
      postId: createId(),
      linkMessageId: createId(),
      conversationId: createId(),
      reverseConversationId: createId(),
      decidedAt: Date.now(),
    });
  };
</script>

<ActivityCtaHost
  kind="moveRequest"
  title={request?.title ?? entry.title ?? untitledLabel(entry.subjectKind)}
  {slots}
  {status}
  missing={m.dm_extras_move_request_unavailable()}
  context={state === "needsYou" ? m.activity_move_context() : null}
  {handled}
  onretry={requestQuery.refetch}
>
  {#snippet facts()}
    {#if asker}
      <ActivityCtaFact>
        {#snippet lead()}
          <ActivityFace person={asker} class="size-4" />
        {/snippet}
        {m.activity_move_asked_by({ name: asker.firstName })}
      </ActivityCtaFact>
    {/if}
    <ActivityCtaFact>
      {#snippet lead()}
        <FolderInput class="size-3.5" aria-hidden="true" />
      {/snippet}
      {request?.team
        ? m.dm_extras_move_request_title({ count, circle: circleLabel(request.team) })
        : m.dm_extras_move_request_title_unknown({ count })}
    </ActivityCtaFact>
  {/snippet}

  {#snippet source()}
    <ActivitySource state={sourceState} note={m.activity_source_deleted()}>
      {#if messages.length > 0}
        <ActivitySourceMessages {messages} />
      {:else}
        <p class="text-[13px] leading-5 text-muted-foreground" role="status">
          {m.activity_source_deleted()}
        </p>
        <div class="rounded-lg border border-border/60 px-3 py-2.5" data-cta-move-preview="">
          <MovePreviewList
            {lines}
            {now}
            variant="full"
            limit={MOVE_CARD_PREVIEW_LINES}
            total={count}
          />
        </div>
      {/if}
    </ActivitySource>
  {/snippet}

  {#snippet actions()}
    {#if state === "needsYou"}
      <Button
        size="sm"
        class="h-8 px-3 text-[13px]"
        disabled={resolve.isPending}
        onclick={() => answer(true)}
      >
        {m.dm_extras_move_approve()}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class="h-8 px-3 text-[13px]"
        disabled={resolve.isPending}
        onclick={() => answer(false)}
      >
        {m.dm_extras_move_decline()}
      </Button>
    {/if}
  {/snippet}
</ActivityCtaHost>
