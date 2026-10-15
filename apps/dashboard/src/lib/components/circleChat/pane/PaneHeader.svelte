<script module lang="ts">
  const BAR_MOTION =
    "transition-[opacity,transform] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:[transition-property:opacity]";
  const BAR_SHOWN = "pointer-events-auto translate-y-0 opacity-100 duration-200";
  const BAR_HIDDEN =
    "pointer-events-none -translate-y-1 opacity-0 duration-150 motion-reduce:translate-y-0";
  const BAR_SURFACE = "border-border/70 bg-background";
  const BAR_SCRUBBED = "border-transparent";
  const BAR_END_PAD = "pr-[calc(0.5rem+var(--pane-gutter,0px))]";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ConversationCard, StatusHistoryItem } from "$lib/components/circleChat/types";
  import type { PanePlacement } from "./ConversationPaneLayout.svelte";
  import type { PaneAgreement, PaneDecision } from "./paneRows";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { providePostCallsState } from "$lib/components/calls/postCallsState.svelte";
  import ScheduleCallDialog from "$lib/components/calls/ScheduleCallDialog.svelte";
  import ConversationMenu from "$lib/components/circleChat/corrections/ConversationMenu.svelte";
  import { provideConversationCorrections } from "$lib/components/circleChat/corrections/corrections.svelte";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import ConversationPublicLink from "$lib/components/publicLinks/ConversationPublicLink.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import PaneHeaderBar from "./PaneHeaderBar.svelte";
  import PaneHeaderFull from "./PaneHeaderFull.svelte";
  import PaneMenuItems from "./PaneMenuItems.svelte";
  import PaneSections from "./PaneSections.svelte";
  import { PaneSectionCounts } from "./paneSectionCounts.svelte";
  import { PaneTop } from "./paneTop.svelte";
  import "./paneCollapse.css";

  interface Props {
    card: ConversationCard | null;
    history?: ReadonlyArray<StatusHistoryItem>;
    agreement?: PaneAgreement | null;
    decision?: PaneDecision | null;
    postId: string;
    teamId: string;
    teamSlug: string;
    placement: PanePlacement;
    onclose: () => void;
    onjump: (messageId: string) => void;
    children?: Snippet<[top: Snippet, bar: Snippet, paneTop: PaneTop]>;
    reason?: Snippet;
    actions?: Snippet;
    leading?: Snippet;
    closable?: boolean;
    ready?: boolean;
    settled?: boolean;
    sliding?: boolean;
  }

  const {
    card,
    history = [],
    agreement = null,
    decision = null,
    postId,
    teamId,
    teamSlug,
    placement,
    onclose,
    onjump,
    children,
    reason,
    actions,
    leading,
    closable = true,
    ready = true,
    settled = true,
    sliding = false,
  }: Props = $props();

  const sectionsId = $props.id();

  let renaming = $state<"full" | "bar" | null>(null);
  let scheduleOpen = $state(false);
  let sectionsOpen = $state(false);
  let publicLink = $state<ReturnType<typeof ConversationPublicLink>>();
  let shareRequested = $state(false);
  let publicWanted = $state(false);
  let barLive = $state(untrack(() => settled));

  provideConversationCorrections(() => teamId);
  const circleConnection = useCircleConnection(() => teamId);
  providePostCallsState(() => ({
    postId,
    teamId,
    teamSlug,
    onSchedule: () => (scheduleOpen = true),
    paused: !ready,
  }));
  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));

  const livePost = $derived(
    !postQuery.stale && postQuery.current?.id === postId ? postQuery.current : undefined,
  );
  const postWarm = untrack(() => livePost !== undefined);
  const holdingPost = $derived(!postWarm && sliding);
  const post = $derived(holdingPost ? undefined : livePost);
  const postSettled = $derived(
    !holdingPost &&
      (post !== undefined ||
        (!postQuery.stale && (postQuery.complete || postQuery.error !== undefined))),
  );
  const actionsPending = $derived(!(postSettled && circleConnection.complete));

  const paneTop = new PaneTop();
  const counts = new PaneSectionCounts(
    () => post,
    () => barLive,
  );
  const pinned = $derived(paneTop.pinned && card !== null);
  const chipInBar = $derived(paneTop.arriving && card !== null);
  const scrubbed = $derived(paneTop.morphing);
  const barPointer = $derived(pinned ? "pointer-events-auto" : "pointer-events-none");
  const barMotion = $derived(pinned ? BAR_SHOWN : BAR_HIDDEN);
  const peekOpen = $derived(sectionsOpen && pinned);
  const padding = $derived(placement === "drawer" ? "px-2" : "pl-4 pr-2");
  const barPadding = $derived(cn(placement === "drawer" ? "pl-2" : "pl-4", BAR_END_PAD));

  const rename = () => {
    renaming = pinned ? "bar" : "full";
    paneTop.hold(true);
  };

  const renamed = () => {
    renaming = null;
    paneTop.hold(false);
  };

  const toTop = () => {
    sectionsOpen = false;
    paneTop.toTop();
  };

  const sharePublicly = () => {
    publicWanted = true;
    if (publicLink === undefined) shareRequested = true;
    else publicLink.open();
  };

  $effect(() => {
    if (settled || paneTop.arriving) barLive = true;
  });

  $effect(() => {
    if (!shareRequested || publicLink === undefined) return;

    shareRequested = false;
    untrack(() => publicLink?.open());
  });
</script>

{#snippet closeButton()}
  {#if closable}
    <Button
      variant="ghost"
      size="icon"
      class="size-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground"
      aria-label={m.circle_chat_pane_close()}
      onclick={onclose}
    >
      {#if placement === "drawer"}
        <ChevronDown class="size-4" />
      {:else}
        <X class="size-4" />
      {/if}
    </Button>
  {/if}
{/snippet}

{#snippet menuItems()}
  {#if post}
    <PaneMenuItems {post} {teamSlug} onSharePublicly={sharePublicly} />
  {/if}
{/snippet}

{#snippet menu()}
  {#if card}
    <ConversationMenu
      {card}
      {teamId}
      hasDecision={decision !== null}
      items={post ? menuItems : undefined}
      onrename={rename}
    />
  {/if}
{/snippet}

{#snippet publicChip()}
  {#if post && (ready || publicWanted)}
    <ConversationPublicLink bind:this={publicLink} postId={post.id} teamId={post.teamId} />
  {/if}
{/snippet}

{#snippet top()}
  <header
    class="relative border-b border-border/70"
    inert={scrubbed && pinned}
    data-circle-pane-header={pinned ? undefined : ""}
    data-pane-header-layout="full"
  >
    <div class={cn("flex min-w-0 flex-col gap-1.5 pb-3 pt-2.5", padding)}>
      <PaneHeaderFull
        {card}
        {history}
        {agreement}
        {decision}
        decisionJump={paneTop.decisionJump}
        {post}
        {teamSlug}
        {placement}
        {ready}
        renaming={renaming === "full"}
        {actionsPending}
        writable={circleConnection.writable}
        {closeButton}
        {menu}
        publicChip={chipInBar ? undefined : publicChip}
        anchor={paneTop.anchor}
        onrename={rename}
        onrenamed={renamed}
        {onjump}
        {reason}
        {actions}
        {leading}
      />
    </div>
    {#if scrubbed}
      <span
        class="pointer-events-none absolute left-0 h-px w-px"
        aria-hidden="true"
        {@attach paneTop.arrival}
        data-pane-collapse-part="arrival"
      ></span>
      <span
        class="pointer-events-none absolute left-0 h-px w-px"
        aria-hidden="true"
        {@attach paneTop.handoff}
        data-pane-collapse-part="handoff"
      ></span>
    {/if}
  </header>
{/snippet}

{#snippet bar()}
  {#if card}
    <header
      class={cn(
        "relative border-b",
        scrubbed ? cn(BAR_SCRUBBED, barPointer) : cn(BAR_SURFACE, BAR_MOTION, barMotion),
      )}
      inert={!pinned}
      aria-hidden={pinned ? undefined : "true"}
      data-circle-pane-header={pinned ? "" : undefined}
      data-collapsed=""
      data-pane-header-layout="bar"
    >
      {#if scrubbed}
        <div
          class="absolute inset-x-0 -bottom-px top-0 bg-background"
          aria-hidden="true"
          data-pane-collapse-part="bar-surface"
        ></div>
        <div
          class="absolute inset-x-0 -bottom-px h-px bg-border/70"
          aria-hidden="true"
          data-pane-collapse-part="bar-hairline"
        ></div>
      {/if}
      <div
        class={cn("relative pb-2 pt-2", barPadding)}
        {@attach paneTop.measureBar}
        data-pane-collapse-part="bar"
      >
        <PaneHeaderBar
          {card}
          {decision}
          decisionJump={paneTop.decisionJump}
          {post}
          {teamSlug}
          {placement}
          live={barLive}
          writable={circleConnection.writable}
          renaming={renaming === "bar"}
          summary={counts.parts}
          sectionsOpen={peekOpen}
          {sectionsId}
          {closeButton}
          {menu}
          publicChip={chipInBar ? publicChip : undefined}
          ontop={toTop}
          onrenamed={renamed}
          ontogglesections={() => (sectionsOpen = !peekOpen)}
          {onjump}
          {reason}
          {actions}
          {leading}
        />
      </div>
      {#if peekOpen && post}
        <div class="relative pb-3 pl-4 pr-[calc(1rem+var(--pane-gutter,0px))]">
          <PaneSections id={sectionsId} {post} {teamSlug} />
        </div>
      {/if}
    </header>
  {/if}
{/snippet}

{#if children}
  {@render children(top, bar, paneTop)}
{:else}
  {@render top()}
{/if}

{#if scheduleOpen}
  <ScheduleCallDialog bind:open={scheduleOpen} {postId} {teamId} {teamSlug} />
{/if}
