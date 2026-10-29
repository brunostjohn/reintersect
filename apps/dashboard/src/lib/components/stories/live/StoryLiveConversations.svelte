<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import StoryLiveConversationRow from "./StoryLiveConversationRow.svelte";
  import StoryLiveFrame from "./StoryLiveFrame.svelte";
  import { useStoryLiveSources } from "./storyLiveSources.svelte";

  interface Props {
    storyId: string;
  }

  const { storyId }: Props = $props();

  const sources = useStoryLiveSources(() => ({ storyId, kind: "conversation" }));
</script>

<StoryLiveFrame
  kind="conversations"
  title={m.stories_document_live_conversations_title()}
  state={sources.state}
  toggle={sources.toggle}
  onmore={sources.more}
  onfewer={sources.fewer}
  onretry={sources.retry}
>
  {#each sources.rows as source (source.id)}
    {#if source.postId}
      <StoryLiveConversationRow postId={source.postId} />
    {/if}
  {/each}
</StoryLiveFrame>
