<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import StoryLiveDecisionRow from "./StoryLiveDecisionRow.svelte";
  import StoryLiveFrame from "./StoryLiveFrame.svelte";
  import { useStoryLiveSources } from "./storyLiveSources.svelte";

  interface Props {
    storyId: string;
  }

  const { storyId }: Props = $props();

  const sources = useStoryLiveSources(() => ({ storyId, kind: "decision" }));
</script>

<StoryLiveFrame
  kind="decisions"
  title={m.stories_document_live_decisions_title()}
  state={sources.state}
  toggle={sources.toggle}
  onmore={sources.more}
  onfewer={sources.fewer}
  onretry={sources.retry}
>
  {#each sources.rows as source (source.id)}
    {#if source.decisionId}
      <StoryLiveDecisionRow decisionId={source.decisionId} />
    {/if}
  {/each}
</StoryLiveFrame>
