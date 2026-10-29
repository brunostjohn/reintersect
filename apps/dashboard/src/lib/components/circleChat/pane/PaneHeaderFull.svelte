<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { Snippet } from "svelte";
  import type { Attachment } from "svelte/attachments";
  import type { ConversationCard, StatusHistoryItem } from "$lib/components/circleChat/types";
  import type { PersonCardAudience } from "$lib/components/persons";
  import type { PanePlacement } from "./ConversationPaneLayout.svelte";
  import type { PaneAgreement, PaneDecision } from "./paneRows";
  import { m } from "@reintersect/copy/messages";
  import { cn, Skeleton } from "@reintersect/ui";
  import { Array } from "effect";
  import { reveal } from "$lib/components/agents/queue/queueMotion.svelte";
  import ConversationTitleInput from "$lib/components/circleChat/corrections/ConversationTitleInput.svelte";
  import {
    MachineText,
    SmartLine,
    StatusChip,
    statusChipLabel,
  } from "$lib/components/circleChat/primitives";
  import { ExternalWaitChip, externalWaitAuthor } from "$lib/components/persons";
  import PaneStoryLine from "$lib/components/stories/pane/PaneStoryLine.svelte";
  import PaneActions from "./PaneActions.svelte";
  import PaneDecisionJump from "./PaneDecisionJump.svelte";
  import PanePeople from "./PanePeople.svelte";
  import PaneSections from "./PaneSections.svelte";
  import PaneStatusHistory from "./PaneStatusHistory.svelte";
  import { panePeople, withWaitingAuthors } from "./paneRows";

  interface Props {
    card: ConversationCard | null;
    history: ReadonlyArray<StatusHistoryItem>;
    agreement: PaneAgreement | null;
    decision: PaneDecision | null;
    decisionJump: (() => void) | null;
    post: NonNullable<QueryResultType<typeof queries.posts.thisPost>> | undefined;
    teamSlug: string;
    placement: PanePlacement;
    ready?: boolean;
    renaming: boolean;
    actionsPending: boolean;
    writable: boolean;
    closeButton: Snippet;
    menu: Snippet;
    publicChip?: Snippet;
    anchor: Attachment<HTMLElement>;
    onrename: () => void;
    onrenamed: () => void;
    onjump: (messageId: string) => void;
    reason?: Snippet;
    actions?: Snippet;
    leading?: Snippet;
  }

  const {
    card,
    history,
    agreement,
    decision,
    decisionJump,
    post,
    teamSlug,
    placement,
    ready = true,
    renaming,
    actionsPending,
    writable,
    closeButton,
    menu,
    publicChip,
    anchor,
    onrename,
    onrenamed,
    onjump,
    reason,
    actions,
    leading,
  }: Props = $props();

  const waits = $derived(card?.externalWaits ?? []);
  const audience = $derived.by((): PersonCardAudience => {
    if (post?.teamId === undefined) return null;

    return { kind: "circle", teamId: post.teamId, teamSlug };
  });
  const externalOnly = $derived.by(
    (): boolean =>
      card !== null &&
      card.status.phase === "waiting" &&
      card.status.label === null &&
      Array.every(card.status.waitingOn, ({ personId }) => personId !== undefined) &&
      waits.length > 0,
  );
  const leadWait = $derived(externalOnly ? waits[0] : undefined);
  const moreWaits = $derived(externalOnly ? waits.slice(1) : waits);
  const people = $derived(
    card === null ? [] : withWaitingAuthors(panePeople(card), Array.map(waits, externalWaitAuthor)),
  );
  const decided = $derived(decision !== null && card?.status.phase === "decided");
  const showHistory = $derived(history.length > (decided ? 0 : 1));
  const titleClass = "text-[15px] font-semibold leading-5 [text-wrap:pretty]";
</script>

<div class="flex min-w-0 items-center gap-2" {@attach anchor} data-pane-header-title-row="">
  {@render leading?.()}
  {#if placement === "drawer"}
    {@render closeButton()}
  {/if}

  <div class="min-w-0 flex-1" data-pane-header-title="">
    {#if card === null}
      <Skeleton class="h-4 w-3/4" />
    {:else if renaming}
      <ConversationTitleInput postId={card.postId} title={card.title} onclose={onrenamed} />
    {:else}
      {#snippet title()}
        {#if card.titleSource === "machine"}
          <MachineText wrap class={cn(titleClass, "text-primary")}>
            <span class="line-clamp-2">{card.title}</span>
          </MachineText>
        {:else}
          <span class={cn(titleClass, "line-clamp-2 text-primary")}>{card.title}</span>
        {/if}
      {/snippet}

      <h2 class="min-w-0">
        {#if writable}
          <button
            type="button"
            class="-mx-1.5 -my-1 block w-[calc(100%+0.75rem)] min-w-0 cursor-text rounded-md px-1.5 py-1 text-start transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
            title={m.common_actions_rename()}
            onclick={onrename}
            data-conversation-title-edit=""
          >
            {@render title()}
          </button>
        {:else}
          {@render title()}
        {/if}
      </h2>
    {/if}
  </div>

  {@render actions?.()}
  {#if card !== null}
    <div class="flex shrink-0" data-pane-header-menu="">
      {@render menu()}
    </div>
  {/if}

  {#if placement === "side"}
    {@render closeButton()}
  {/if}
</div>

<div
  class={cn("flex min-w-0 flex-col gap-2", placement === "drawer" ? "px-2" : "pr-2")}
  data-pane-header-rows={card === null ? undefined : ""}
>
  {#if card === null}
    <Skeleton class="h-3 w-1/2" />
    <div class="flex items-center gap-2" aria-hidden="true">
      <Skeleton class="h-5 w-24 rounded-sm" />
      <Skeleton class="ms-auto h-6 w-16 rounded-full" />
    </div>
  {:else}
    <div class="flex min-w-0 flex-col [&:not(:has(>*))]:hidden">
      <SmartLine
        text={card.whereStands}
        why={card.whereStandsWhy}
        size="pane"
        pending={card.linePending}
        {onjump}
      />
    </div>

    <div class="flex min-h-7 min-w-0 items-center gap-1">
      {#if reason}
        {@render reason()}
      {:else if decision && decided}
        <PaneDecisionJump {decision} label={statusChipLabel(card.status)} onjump={decisionJump} />
      {:else if leadWait}
        <ExternalWaitChip wait={leadWait} {audience} />
      {:else}
        <StatusChip status={card.status} size="row" class="min-w-0" {onjump} />
      {/if}
      {#if showHistory}
        <PaneStatusHistory {history} {agreement} {onjump} />
      {/if}
      {@render publicChip?.()}
      <PanePeople {people} context={{ audience, waits }} class="ms-auto" />
    </div>

    {#if moreWaits.length > 0}
      <div
        class="flex min-w-0 flex-wrap items-center gap-x-3"
        in:reveal
        data-pane-external-waits=""
      >
        {#each moreWaits as wait (wait.id)}
          <ExternalWaitChip {wait} {audience} />
        {/each}
      </div>
    {/if}

    {#if decision && !decided}
      <PaneDecisionJump
        {decision}
        label={m.common_labels_decision()}
        onjump={decisionJump}
        class="max-w-full self-start"
      />
    {/if}

    {#if actionsPending}
      <div class="h-7" aria-hidden="true"></div>
    {:else if post && writable}
      <div class="flex min-w-0 flex-col gap-2 [&:not(:has(>*>*))]:hidden">
        <PaneActions {post} {teamSlug} />
      </div>
    {/if}

    <PaneStoryLine postId={card.postId} visible={ready} />

    {#if post && ready}
      <PaneSections {post} {teamSlug} />
    {/if}
  {/if}
</div>
