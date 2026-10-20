<script lang="ts">
  import type { ConversationsDisplay, ConversationsFilters } from "./conversationsFilters";
  import { untrack } from "svelte";
  import PaneStoryScene from "$lib/components/circleChat/pane/PaneStoryScene.svelte";
  import { STORY_NOW } from "$lib/components/circleChat/pane/paneStorySpecs";
  import { STORY_TEAM } from "$lib/components/circleChat/pane/paneStoryViews";
  import { paneHref } from "$lib/components/circleChat/pane/paneUrls";
  import CircleConversationsView from "./CircleConversationsView.svelte";

  interface Props {
    initialFilters: ConversationsFilters;
    initialDisplay?: ConversationsDisplay;
    initialOpen?: string;
  }

  const { initialFilters, initialDisplay = "table", initialOpen }: Props = $props();

  const VIEW_URL = new URL(`https://app.reintersect.com/circles/${STORY_TEAM.slug}/conversations`);

  let filters = $state(untrack(() => initialFilters));
  let display = $state(untrack(() => initialDisplay));
</script>

<PaneStoryScene conversationId={initialOpen} now={STORY_NOW}>
  {#snippet children(open, selectedId)}
    <CircleConversationsView
      teamId={STORY_TEAM.id}
      teamSlug={STORY_TEAM.slug}
      {filters}
      {display}
      {selectedId}
      now={STORY_NOW}
      hrefFor={(postId) =>
        paneHref({ url: VIEW_URL, teamSlug: STORY_TEAM.slug, postId, canonical: false })}
      onopen={open}
      onfilters={(next) => {
        filters = next;
      }}
      ondisplay={(next) => {
        display = next;
      }}
    />
  {/snippet}
</PaneStoryScene>
