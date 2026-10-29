<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { conversationPath } from "@reintersect/effect/schema";
  import { cn, Skeleton } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { queries } from "@reintersect/zero";
  import { MACHINE_TITLE_TONE, MachineText } from "$lib/components/circleChat/primitives";
  import { conversationTitle } from "$lib/components/circleChat/rowLabels";
  import { useStoryDocumentReady } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    STORY_LIVE_LINK_CLASS,
    STORY_LIVE_ROW_CLASS,
    STORY_LIVE_STATE_ROW_CLASS,
  } from "./liveRowClasses";

  interface Props {
    postId: string;
  }

  const { postId }: Props = $props();

  const query = useZeroQuery(() => queries.circleChat.relatedCard({ postId }));

  const card = $derived(query.current?.id === postId ? query.current : undefined);
  const href = $derived(
    card?.team ? conversationPath({ postId: card.id, teamSlug: card.team.slug }) : undefined,
  );
  const machine = $derived(card?.titleSource === "machine");

  useStoryDocumentReady({
    key: "live-conversation-row",
    ready: () => card !== undefined || query.complete || query.error !== undefined,
  });
</script>

{#if card}
  <a
    {href}
    class={cn(STORY_LIVE_ROW_CLASS, STORY_LIVE_LINK_CLASS)}
    data-story-live-row="conversation"
  >
    <span class="flex h-5 items-center justify-center">
      <PhaseGlyph phase={card.phase} />
    </span>
    <span class="flex min-w-0 flex-col">
      <span
        class={cn(
          "truncate text-[13px] font-medium leading-5",
          machine ? MACHINE_TITLE_TONE : "text-foreground",
        )}
      >
        {conversationTitle(card.titleText)}
      </span>
      <span class="flex min-w-0 items-center gap-1 text-xs leading-4 text-muted-foreground">
        {#if card.team}
          <span aria-hidden="true">{card.team.emoji}</span>
          <span class="max-w-[50%] shrink-0 truncate">{card.team.name}</span>
        {/if}
        {#if card.team && card.whereStands}
          <span aria-hidden="true">·</span>
        {/if}
        {#if card.whereStands}
          <MachineText class="min-w-0 flex-1 text-xs leading-4">{card.whereStands}</MachineText>
        {/if}
      </span>
    </span>
  </a>
{:else if query.error !== undefined}
  <p class={STORY_LIVE_STATE_ROW_CLASS} role="alert">{m.stories_document_live_failed()}</p>
{:else if query.complete}
  <p class={STORY_LIVE_STATE_ROW_CLASS}>{m.stories_document_live_conversation_unavailable()}</p>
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
