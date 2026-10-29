<script lang="ts">
  import type { StoryPhaseChangeRow } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { StoryHistoryPhaseItem } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useStoryDocumentReady } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
  import { storyFirstName } from "$lib/components/stories/document/storyGateLabels.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useAgentNoun } from "$lib/preferences";
  import {
    STORY_ASIDE_ACTION_CLASS,
    STORY_ASIDE_HEADER_CLASS,
    STORY_ASIDE_HEADING_CLASS,
  } from "./asidePanelClasses";
  import StoryHistoryItem from "./StoryHistoryItem.svelte";
  import {
    getStoryHistoryMomentsQuery,
    nextStoryHistoryShown,
    STORY_HISTORY_PREVIEW,
    storyHistoryFeed,
    storyHistoryMemberIds,
    storyHistoryPage,
    storyHistoryRows,
  } from "./storyHistory";
  import { storyHistoryEntries } from "./storyHistoryEntries";

  interface Props {
    storyId: string;
    blocks: ReadonlyArray<JSONContent>;
    phaseChanges: ReadonlyArray<StoryPhaseChangeRow>;
  }

  const { storyId, blocks, phaseChanges }: Props = $props();

  const headingId = $props.id();
  const auth = useAuthContext();
  const agentNoun = useAgentNoun();

  let shown = $state(STORY_HISTORY_PREVIEW);
  let painted = $state(false);

  const now = Date.now();
  const moments = useZeroQuery(() => getStoryHistoryMomentsQuery(storyId, shown));
  const entries = $derived(storyHistoryEntries(blocks));
  const items = $derived(
    storyHistoryFeed({ entries, moments: moments.current ?? [], phaseChanges }),
  );
  const page = $derived(storyHistoryPage({ items, shown }));
  const rows = $derived(storyHistoryRows({ items: page.visible, clock: { now } }));
  const memberIds = $derived(storyHistoryMemberIds(page.visible));
  const members = useZeroQuery(() =>
    memberIds.length === 0 ? undefined : queries.people.typersMembers({ typers: memberIds }),
  );
  const known = $derived(
    (moments.complete || moments.incompleteWithData || moments.error !== undefined) &&
      (memberIds.length === 0 ||
        members.complete ||
        members.incompleteWithData ||
        members.error !== undefined),
  );
  const reveal = $derived({ duration: prefersReducedMotion.current ? 0 : 150 });

  useStoryDocumentReady({ key: "story-history", ready: () => known });

  $effect.pre(() => {
    if (known) painted = true;
  });

  const nameOf = (memberId: string | null) => {
    if (memberId === null) return agentNoun.title;
    if (memberId === auth.memberId) return m.stories_page_history_you();

    return Option.match(
      Array.findFirst(members.current ?? [], ({ id }) => id === memberId),
      { onNone: () => "", onSome: (member) => storyFirstName(member.user) },
    );
  };

  const phaseText = (item: StoryHistoryPhaseItem) => {
    const phase = m.circle_chat_status_phase({ phase: item.phase });

    return item.memberId === null
      ? m.stories_page_history_phase_machine({ phase })
      : m.stories_page_history_phase_person({ name: nameOf(item.memberId), phase });
  };
</script>

{#if (known || painted) && rows.length > 0}
  <section class="flex flex-col" aria-labelledby={headingId} data-story-history="" in:fade={reveal}>
    <header class={STORY_ASIDE_HEADER_CLASS}>
      <h3 id={headingId} class={STORY_ASIDE_HEADING_CLASS}>{m.stories_page_history_title()}</h3>
    </header>

    <ol class="m-0 mt-1 flex list-none flex-col p-0">
      {#each rows as row (row.key)}
        {#if row.type === "month"}
          <li
            class="pb-2 text-xs font-medium leading-4 text-muted-foreground [&:not(:first-child)]:pt-1"
            data-story-history-month=""
          >
            {row.label}
          </li>
        {:else}
          <StoryHistoryItem {row} {phaseText} />
        {/if}
      {/each}
    </ol>

    {#if page.more}
      <button
        type="button"
        class={cn(STORY_ASIDE_ACTION_CLASS, "-ms-1.5 mt-2")}
        onclick={() => (shown = nextStoryHistoryShown(shown))}
        data-story-history-more=""
      >
        {shown === STORY_HISTORY_PREVIEW
          ? m.stories_page_history_show_all()
          : m.stories_page_history_show_more()}
      </button>
    {/if}
  </section>
{/if}
