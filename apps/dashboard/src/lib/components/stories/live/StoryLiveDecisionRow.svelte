<script lang="ts">
  import Gavel from "@lucide/svelte/icons/gavel";
  import { m } from "@reintersect/copy/messages";
  import { conversationPath } from "@reintersect/effect/schema";
  import { cn, Skeleton } from "@reintersect/ui";
  import { PHASE_TONES } from "@reintersect/ui/phaseGlyph";
  import { queries } from "@reintersect/zero";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import { useStoryDocumentReady } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    STORY_LIVE_LINK_CLASS,
    STORY_LIVE_ROW_CLASS,
    STORY_LIVE_STATE_ROW_CLASS,
  } from "./liveRowClasses";

  interface Props {
    decisionId: string;
  }

  const { decisionId }: Props = $props();

  const query = useZeroQuery(() =>
    queries.citations.citedSource({ kind: "resolution_note", ref: decisionId }),
  );

  const post = $derived(query.current?.decisions?.id === decisionId ? query.current : undefined);
  const decision = $derived(post?.decisions);
  const superseded = $derived(
    post !== undefined && post.currentDecisionId !== null && post.currentDecisionId !== decisionId,
  );
  const href = $derived(
    post?.team ? conversationPath({ postId: post.id, teamSlug: post.team.slug }) : undefined,
  );

  useStoryDocumentReady({
    key: "live-decision-row",
    ready: () => post !== undefined || query.complete || query.error !== undefined,
  });
</script>

{#if post && decision}
  <a {href} class={cn(STORY_LIVE_ROW_CLASS, STORY_LIVE_LINK_CLASS)} data-story-live-row="decision">
    <span class="flex h-5 items-center justify-center">
      <Gavel class={cn("size-3.5", PHASE_TONES.decided)} aria-hidden="true" />
    </span>
    <span class="flex min-w-0 flex-col">
      <span class="truncate text-[13px] font-medium leading-5 text-foreground">
        {decision.titleText}
      </span>
      <span class="flex min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground">
        {#if superseded}
          <span class="shrink-0">{m.common_labels_superseded()}</span>
        {:else if post.team}
          <span aria-hidden="true">{post.team.emoji}</span>
          <span class="max-w-[50%] shrink-0 truncate">{post.team.name}</span>
        {/if}
        {#if (superseded || post.team) && decision.summaryText}
          <span aria-hidden="true">·</span>
        {/if}
        {#if decision.summaryText}
          <MachineText class="min-w-0 flex-1 text-xs leading-4">{decision.summaryText}</MachineText>
        {/if}
      </span>
    </span>
  </a>
{:else if query.error !== undefined}
  <p class={STORY_LIVE_STATE_ROW_CLASS} role="alert">{m.stories_document_live_failed()}</p>
{:else if query.complete}
  <p class={STORY_LIVE_STATE_ROW_CLASS}>{m.stories_document_live_decision_unavailable()}</p>
{:else}
  <div class={STORY_LIVE_ROW_CLASS} aria-hidden="true">
    <span class="flex h-5 items-center justify-center">
      <Skeleton class="size-3.5 rounded-full" />
    </span>
    <span class="flex flex-col gap-1.5 pt-1">
      <Skeleton class="h-3 w-3/5" />
      <Skeleton class="h-2.5 w-4/5" />
    </span>
  </div>
{/if}
