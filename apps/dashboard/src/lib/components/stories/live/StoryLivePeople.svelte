<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { storyLiveState } from "./livePaging";
  import { storyParticipantIds } from "./livePeople";
  import StoryLiveFrame from "./StoryLiveFrame.svelte";
  import StoryLivePerson from "./StoryLivePerson.svelte";

  interface Props {
    storyId: string;
  }

  const { storyId }: Props = $props();

  const zero = useZero();

  const storyQuery = useZeroQuery(() => queries.stories.byId({ storyId }));

  const story = $derived(storyQuery.current?.id === storyId ? storyQuery.current : undefined);
  const memberIds = $derived(storyParticipantIds(story?.participantMemberIds));
  const state = $derived(
    storyLiveState({
      count: memberIds.length,
      complete: story !== undefined || storyQuery.complete,
      failed: storyQuery.error !== undefined,
    }),
  );
  const viewerId = $derived(zero.context?.memberId ?? "");
</script>

<StoryLiveFrame
  kind="people"
  title={m.stories_document_live_people_title()}
  {state}
  onretry={() => storyQuery.refetch()}
>
  <ul class="m-0 -ms-1 flex list-none flex-wrap items-center gap-x-0.5 gap-y-0.5 p-0">
    {#each memberIds as memberId (memberId)}
      <li class="min-w-0 max-w-full">
        <StoryLivePerson {memberId} {viewerId} />
      </li>
    {/each}
  </ul>
</StoryLiveFrame>
