<script lang="ts">
  import type { CallRecord, CallRsvpResponse } from "$lib/components/calls/callRecord";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Phone from "@lucide/svelte/icons/phone";
  import { m } from "@reintersect/copy/messages";
  import { Collapsible, cn } from "@reintersect/ui";
  import { useCallIntent } from "$lib/components/calls/callIntent.svelte";
  import { mirrorDetached } from "$lib/components/calls/callMirror";
  import { provideCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { callPath } from "$lib/components/calls/callPaths";
  import InviteToCallDialog from "$lib/components/calls/invite/InviteToCallDialog.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { testIdProps } from "$lib/utils";
  import {
    CALLS_BLOCK_SHOWN,
    callsBlockCards,
    isLiveCard,
    shownCallsBlockCards,
  } from "./blockCards";
  import CallsBlockCard from "./CallsBlockCard.svelte";
  import ConnectedCallCard from "./ConnectedCallCard.svelte";
  import { useCallSeams } from "./callSeams";
  import { useCollapsibleBlockState } from "./collapsibleBlockState.svelte";
  import MoveCallDialog from "./MoveCallDialog.svelte";
  import RenameCallDialog from "./RenameCallDialog.svelte";
  import { CALLS_BLOCK_ID } from "./revealCallsBlock";

  interface Props {
    postId: string;
    teamId: string;
    teamSlug: string;
  }

  const { postId, teamId, teamSlug }: Props = $props();

  provideCallNoun(() => "meeting");

  const intent = useCallIntent(() => ({ postId, teamId, teamSlug, source: "calls_block" }));
  const seams = useCallSeams();
  const circleWritable = useCircleWritable();

  const calls = $derived(intent.calls);
  const cards = $derived(
    callsBlockCards({ calls: calls.calls, mirrors: calls.mirrors, nowMs: calls.nowMs }),
  );
  const live = $derived(cards.some(isLiveCard));
  const connection = useCircleConnection(() => (calls.mirrors.length > 0 ? teamId : undefined));
  const openState = useCollapsibleBlockState(() => ({
    key: postId,
    autoOpen: cards.length <= CALLS_BLOCK_SHOWN,
  }));
  const heading = $derived(
    cards.length > 1
      ? m.calls_recap_block_heading_count({ count: cards.length })
      : m.calls_recap_block_heading(),
  );
  const shownCards = $derived(shownCallsBlockCards(cards, openState.expanded));

  let renameOpen = $state(false);
  let renameCallId = $state<string | undefined>();
  let renameSession = $state(0);

  const renameTarget = $derived(
    renameCallId === undefined ? undefined : calls.calls.find(({ id }) => id === renameCallId),
  );

  let inviteOpen = $state(false);
  let inviteCallId = $state<string | undefined>();
  let inviteSession = $state(0);

  const inviteTarget = $derived(
    inviteCallId === undefined ? undefined : calls.calls.find(({ id }) => id === inviteCallId),
  );

  let moveOpen = $state(false);
  let moveCallId = $state<string | undefined>();
  let moveSession = $state(0);

  const moveTarget = $derived(
    moveCallId === undefined ? undefined : calls.calls.find(({ id }) => id === moveCallId),
  );

  const summaryPath = (callId: string) => `${callPath({ teamSlug, postId, callId })}/summary`;

  const openRename = (callId: string) => {
    renameCallId = callId;
    renameSession += 1;
    renameOpen = true;
  };

  const openInvite = (callId: string) => {
    inviteCallId = callId;
    inviteSession += 1;
    inviteOpen = true;
  };

  const openMove = (callId: string) => {
    moveCallId = callId;
    moveSession += 1;
    moveOpen = true;
  };

  const detached = (originPeerId: string) =>
    connection.complete && mirrorDetached({ originPeerId, connection: connection.identity });

  const joinMirror = (mirrorId: string) =>
    circleWritable.current
      ? () => void intent.join(mirrorId, { skipPreview: false, source: "connected_card" })
      : undefined;

  const closeActions = (call: CallRecord) => ({
    canCancel: calls.canCancel(call),
    onCancel: () => calls.cancel(call.id),
    onEnd: seams.onEnd && calls.canEnd(call) ? () => seams.onEnd?.(call.id) : undefined,
  });

  const writeActions = (call: CallRecord) => ({
    callHref: callPath({ teamSlug, postId, callId: call.id }),
    onOpen: () => void intent.join(call.id, { skipPreview: false }),
    onJoin: () => void intent.join(call.id, { skipPreview: false }),
    onCopyLink: () => void calls.copyLink(call, "card"),
    onRetry: seams.onRetry ? () => seams.onRetry?.(call.id) : undefined,
    onRename: calls.canRename(call) ? () => openRename(call.id) : undefined,
    onMove: calls.canMove(call) ? () => openMove(call.id) : undefined,
    onInvite: calls.canInvite(call) ? () => openInvite(call.id) : undefined,
    onRsvp: (response: CallRsvpResponse) => calls.rsvp(call.id, response),
  });
</script>

{#if cards.length > 0}
  <Collapsible.Root
    id={CALLS_BLOCK_ID}
    open={openState.open}
    onOpenChange={openState.toggle}
    class="group/calls @container -mt-2"
    {...testIdProps("callsBlock")}
  >
    <Collapsible.Trigger
      class="flex cursor-pointer items-center gap-1.5 py-1 text-left text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Phone class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{heading}</span>
      {#if live && !openState.open}
        <span
          class="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
          aria-hidden="true"
        ></span>
        <span class="sr-only">{m.calls_recap_card_live()}</span>
      {/if}
      <ChevronDown
        class="size-3.5 shrink-0 transition-transform group-data-[state=open]/calls:rotate-180 motion-reduce:transition-none"
      />
    </Collapsible.Trigger>

    <Collapsible.Content
      class={cn(
        openState.animated &&
          "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down",
        openState.animating ? "overflow-hidden" : "overflow-visible",
      )}
    >
      {#if openState.mounted}
        <div class="flex flex-col gap-1.5 pt-1">
          {#each shownCards as card (card.id)}
            {#if card.kind === "call"}
              <CallsBlockCard
                call={card.call}
                cardState={card.state}
                nowMs={calls.nowMs}
                joinPending={intent.pending}
                viewerMemberId={calls.memberId}
                summaryHref="{summaryPath(card.id)}?source=card"
                transcriptHref="{summaryPath(card.id)}?source=card&tab=transcript"
                {...closeActions(card.call)}
                {...circleWritable.current ? writeActions(card.call) : {}}
              />
            {:else}
              <ConnectedCallCard
                mirror={card.mirror}
                cardState={card.state}
                nowMs={calls.nowMs}
                detached={detached(card.mirror.originPeerId)}
                joinPending={intent.pending}
                callHref={callPath({ teamSlug, postId, callId: card.id })}
                summaryHref="{summaryPath(card.id)}?source=card"
                onJoin={joinMirror(card.id)}
              />
            {/if}
          {/each}
          {#if shownCards.length < cards.length}
            <button
              type="button"
              class="w-fit rounded-md px-1 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-calls-block-show-all=""
              onclick={openState.expand}
            >
              {m.calls_recap_block_show_all({ count: cards.length })}
            </button>
          {/if}
        </div>
      {/if}
    </Collapsible.Content>
  </Collapsible.Root>
{/if}

{#if renameTarget}
  {#key renameSession}
    <RenameCallDialog
      bind:open={renameOpen}
      currentTitle={renameTarget.title}
      onSave={(title) => calls.rename(renameTarget.id, title)}
    />
  {/key}
{/if}

{#if inviteTarget}
  {#key inviteSession}
    <InviteToCallDialog bind:open={inviteOpen} call={inviteTarget} {calls} />
  {/key}
{/if}

{#if moveTarget?.scheduledFor}
  {#key moveSession}
    <MoveCallDialog
      bind:open={moveOpen}
      callId={moveTarget.id}
      scheduledFor={moveTarget.scheduledFor}
      durationMinutes={moveTarget.durationMinutes}
      onSave={calls.move}
    />
  {/key}
{/if}
