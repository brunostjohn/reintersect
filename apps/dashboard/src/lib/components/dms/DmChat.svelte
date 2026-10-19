<script module lang="ts">
  const JUMP_BAND_PX = 40;

  const OVERLAY_SELECTOR = '[role="dialog"], [role="menu"]';
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { IsPhone, ScrollButton } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { tick, untrack } from "svelte";
  import { pushState } from "$app/navigation";
  import { page } from "$app/state";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { createDmChatSurface } from "$lib/components/chatSurface/dmSurface.svelte";
  import { JUMP_BUTTON_CLASS } from "$lib/components/circleChat/chat/CircleChatList.svelte";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import DmAgreedCard from "$lib/components/dms/agreed/DmAgreedCard.svelte";
  import MoveSelectionBar from "$lib/components/dms/move/MoveSelectionBar.svelte";
  import MoveToCircleDialog from "$lib/components/dms/move/MoveToCircleDialog.svelte";
  import { provideDmMoveFlow } from "$lib/components/dms/move/moveFlow.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { shouldAutofocusComposer } from "$lib/composerAutofocus";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import DmChatComposer from "./DmChatComposer.svelte";
  import DmChatList from "./DmChatList.svelte";
  import MessagePartner from "./MessagePartner.svelte";

  interface Props {
    partnerId: string;
    header?: Snippet | null;
    autofocus?: boolean;
    now?: number;
    extras?: boolean;
  }

  const { partnerId, header, autofocus = false, now, extras }: Props = $props();

  const auth = useAuthContext();
  const flag = useCircleChatFlag();
  const phone = new IsPhone();
  const personQuery = useZeroQuery(() => queries.people.person({ memberId: partnerId }));

  const partnerName = $derived(personQuery.current?.user?.firstName ?? "");
  const writable = $derived(personQuery.current !== undefined);
  const noteToSelf = $derived(partnerId === auth.memberId);
  const extrasEnabled = $derived(extras ?? flag.flagValue === true);

  const move = provideDmMoveFlow(() => extrasEnabled && writable && !noteToSelf);

  provideChatInteraction({
    surface: createDmChatSurface({
      partnerId: () => partnerId,
      writable: () => writable,
      extras: () => extrasEnabled,
      selection: move,
    }),
  });

  let composerHeight = $state(0);
  let list = $state<ReturnType<typeof DmChatList> | null>(null);
  let composer = $state<ReturnType<typeof DmChatComposer>>();
  const reviewHistory = { pushed: false };

  const awayFromLatest = $derived(list?.isAwayFromLatest() ?? false);

  export const focusComposer = () => composer?.focus();

  const leaveReviewHistory = () => {
    if (page.state.dmMove === true) history.back();
  };

  const openReview = () => {
    move.review();
    if (!(move.reviewing && phone.current) || page.state.dmMove === true) return;

    pushState("", { ...page.state, dmMove: true });
  };

  const closeReview = () => {
    move.closeReview();
    leaveReviewHistory();
  };

  const endMove = () => {
    move.cancel();
    leaveReviewHistory();
    if (shouldAutofocusComposer()) void tick().then(() => composer?.focus());
  };

  const cancelOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (!move.active || move.reviewing) return;
    if (event.target instanceof Element && event.target.closest(OVERLAY_SELECTOR) !== null) return;

    endMove();
  };

  $effect(() => {
    if (page.state.dmMove === true) {
      reviewHistory.pushed = true;
      return;
    }
    if (!reviewHistory.pushed) return;

    reviewHistory.pushed = false;
    untrack(() => move.closeReview());
  });
</script>

<svelte:window onkeydown={cancelOnEscape} />

{#snippet partnerHeader()}
  <div class="flex h-12 shrink-0 items-center border-b border-border/70 bg-background px-3">
    <MessagePartner memberId={partnerId} />
  </div>
{/snippet}

<section class="relative isolate flex h-full min-h-0 w-full flex-col" data-dm-chat={partnerId}>
  {@render (header === undefined ? partnerHeader : header)?.()}

  <div class="relative min-h-0 flex-1">
    <DmChatList
      bind:this={list}
      {partnerId}
      {partnerName}
      endInset={composerHeight + JUMP_BAND_PX}
      fadeInset={composerHeight}
      fadeBand={JUMP_BAND_PX}
      jumpButton={false}
      {now}
    />

    {#if extrasEnabled && !noteToSelf}
      <div class="pointer-events-none absolute inset-x-0 top-0 z-20" data-dm-chat-agreed-layer="">
        <div class="pointer-events-auto mx-auto w-full max-w-3xl">
          <DmAgreedCard {partnerId} />
        </div>
      </div>
    {/if}

    <div
      class="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col"
      data-dm-chat-composer-overlay=""
    >
      <div class="flex shrink-0 items-center justify-center" style:height="{JUMP_BAND_PX}px">
        <span
          class={awayFromLatest ? "pointer-events-auto" : undefined}
          onwheel={(event) => list?.scrollByWheel(event)}
        >
          <ScrollButton
            awayFromBottom={awayFromLatest}
            onclick={() => list?.returnToLatest()}
            class={JUMP_BUTTON_CLASS}
          />
        </span>
      </div>

      <div bind:clientHeight={composerHeight}>
        <div class="pointer-events-auto relative mx-auto w-full max-w-3xl">
          {#if writable}
            <div
              class={move.active ? "invisible" : undefined}
              inert={move.active}
              onfocusin={(event) => {
                if (event.target instanceof HTMLElement && event.target.isContentEditable)
                  list?.keepLatestVisible();
              }}
            >
              <DmChatComposer bind:this={composer} {partnerId} {partnerName} {autofocus} />
            </div>

            {#if move.active}
              <MoveSelectionBar
                class="absolute inset-x-0 bottom-0"
                count={move.lines.length}
                capped={move.capped}
                oncancel={endMove}
                onmove={openReview}
              />
            {/if}
          {/if}
        </div>
      </div>
    </div>
  </div>

  {#if move.reviewing}
    <MoveToCircleDialog
      bind:open={
        () => move.reviewing,
        (next) => {
          if (!next) closeReview();
        }
      }
      {partnerId}
      {partnerName}
      lines={move.lines}
      {now}
      onsent={endMove}
    />
  {/if}
</section>
