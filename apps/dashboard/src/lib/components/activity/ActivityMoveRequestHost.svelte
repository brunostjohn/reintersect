<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import FolderInput from "@lucide/svelte/icons/folder-input";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath } from "@reintersect/effect/schema";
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
  import ActivityCtaHost from "./ActivityCtaHost.svelte";
  import ActivitySource from "./ActivitySource.svelte";
  import ActivitySourceMessages from "./ActivitySourceMessages.svelte";
  import { ACTIVITY_CTA_PRIMARY, ACTIVITY_CTA_SECONDARY } from "./activityCta";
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
  const messageIds = $derived(request?.messageIds ?? []);
  const malformed = $derived(request !== undefined && messageIds.length === 0);
  const messagesQuery = useZeroQuery(() =>
    partnerId && messageIds.length > 0
      ? queries.people.messagesByIds({ personId: partnerId, messageIds: [...messageIds] })
      : undefined,
  );
  const messages = $derived(
    sourceMessagesOfRows(dmChatRows(messagesQuery.current ?? [], { viewerId: auth.memberId })),
  );
  const messagesSettled = $derived(messagesQuery.complete || messagesQuery.error !== undefined);
  const shown = $derived.by(() => {
    if (malformed) return "malformed";
    if (messages.length > 0 && messages.length >= messageIds.length) return "thread";
    if (!messagesSettled) return "loading";
    if (lines.length > 0) return "preview";

    return messages.length > 0 ? "thread" : "deleted";
  });
  const sourceState = $derived.by(() => {
    if (shown === "thread" || shown === "preview") return "ready";
    return shown === "loading" ? "loading" : "unavailable";
  });
  const sourceNote = $derived.by(() => {
    if (malformed) return m.activity_move_no_messages();

    return messagesQuery.error === undefined
      ? m.activity_source_unavailable()
      : m.activity_source_failed();
  });
  const count = $derived(messageIds.length);
  const status = $derived.by(() => {
    if (request) return "ready";
    if (requestQuery.error !== undefined) return "failed";

    return requestQuery.complete ? "missing" : "loading";
  });
  const context = $derived.by(() => {
    if (state !== "needsYou") return null;

    return malformed ? m.activity_move_nothing_to_move() : m.activity_move_context();
  });
  const circleName = $derived(request?.team ? circleLabel(request.team) : null);
  const statement = $derived.by(() => {
    if (malformed) return circleName ? m.activity_move_to_circle({ circle: circleName }) : null;

    return circleName
      ? m.dm_extras_move_request_title({ count, circle: circleName })
      : m.dm_extras_move_request_title_unknown({ count });
  });
  const movedTo = $derived(
    state === "moved" && request?.team && request.postId
      ? conversationPath({ teamSlug: request.team.slug, postId: request.postId })
      : null,
  );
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

{#snippet movedLink()}
  <a
    href={movedTo}
    class="font-medium underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    {m.activity_move_approved_to({ circle: circleName ?? "" })}
  </a>
{/snippet}

<ActivityCtaHost
  kind="moveRequest"
  title={request?.title ?? entry.title ?? untitledLabel(entry.subjectKind)}
  {slots}
  {status}
  missing={m.dm_extras_move_request_unavailable()}
  {context}
  {statement}
  {handled}
  handledTone={state === "declined" ? "declined" : "done"}
  handledLink={movedTo ? movedLink : undefined}
  onretry={requestQuery.refetch}
>
  {#snippet lead()}
    <FolderInput />
  {/snippet}

  {#snippet source()}
    <ActivitySource
      label={m.activity_source_dm_with({ name: asker?.firstName ?? m.common_labels_member() })}
      state={sourceState}
      note={sourceNote}
      onretry={messagesQuery.error === undefined ? undefined : messagesQuery.refetch}
    >
      {#if shown === "thread"}
        <ActivitySourceMessages {messages} />
      {:else}
        <div data-cta-move-preview="">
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
        class={ACTIVITY_CTA_PRIMARY}
        disabled={resolve.isPending || malformed}
        onclick={() => answer(true)}
      >
        {m.dm_extras_move_approve()}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class={ACTIVITY_CTA_SECONDARY}
        disabled={resolve.isPending}
        onclick={() => answer(false)}
      >
        {m.dm_extras_move_decline()}
      </Button>
    {/if}
  {/snippet}
</ActivityCtaHost>
