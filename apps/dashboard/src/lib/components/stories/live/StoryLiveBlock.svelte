<script lang="ts">
  import type { StoryLiveBlockProps } from "@reintersect/tiptap-svelte";
  import StoryLiveActivity from "./StoryLiveActivity.svelte";
  import StoryLiveConversations from "./StoryLiveConversations.svelte";
  import StoryLiveDecisions from "./StoryLiveDecisions.svelte";
  import StoryLivePeople from "./StoryLivePeople.svelte";
  import StoryLiveSettled from "./StoryLiveSettled.svelte";

  const { kind, storyId }: StoryLiveBlockProps = $props();
</script>

{#if kind === "conversations"}
  <StoryLiveConversations {storyId} />
{:else if kind === "decisions"}
  <StoryLiveDecisions {storyId} />
{:else if kind === "people"}
  <StoryLivePeople {storyId} />
{:else if kind === "activity"}
  <StoryLiveActivity {storyId} />
{:else if kind === "settled"}
  <StoryLiveSettled {storyId} />
{/if}
