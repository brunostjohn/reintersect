<script lang="ts">
  import type { CallRelationships } from "$lib/components/calls/relationships/types";
  import type { CallLiveState } from "$lib/components/calls/types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import RelationshipsStoryScope from "$lib/components/calls/relationships/RelationshipsStoryScope.svelte";
  import { CATCH_UP_SELF_MEMBER_ID } from "$lib/components/calls/stage/live/catchUpFixtures";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { STORY_META, STORY_NOW } from "$lib/components/calls/stories/fixtures";
  import CallPreview from "./CallPreview.svelte";
  import DoorwayCatchUp from "./DoorwayCatchUp.svelte";
  import { STORY_PEOPLE, storyMedia } from "./storyStream";

  interface Props {
    live: CallLiveState | "loading";
    joinFailed?: boolean;
    catchUp?: boolean;
    relationships?: CallRelationships;
  }

  const { live, joinFailed = false, catchUp = true, relationships }: Props = $props();

  const queryClient = new QueryClient();
  const media = storyMedia();
  const noop = () => undefined;

  const source = () =>
    live === "loading" ? new Promise<CallLiveState>(noop) : Promise.resolve(live);

  setIsPhoneContext();
</script>

<QueryClientProvider client={queryClient}>
  <CallStoryFrame class="h-dvh">
    <CallPreview
      meta={STORY_META}
      callTitle={null}
      people={STORY_PEOPLE}
      presentCount={STORY_PEOPLE.length}
      {media}
      scheduledFor={null}
      closed={false}
      joining={false}
      {joinFailed}
      conversationPath="/circles/launch/conversation/post"
      now={() => STORY_NOW}
      onMediaChange={noop}
      onJoin={noop}
      onCopyLink={noop}
    >
      {#snippet aside()}
        <RelationshipsStoryScope {relationships}>
          <DoorwayCatchUp
            callId="call-story"
            selfMemberId={CATCH_UP_SELF_MEMBER_ID}
            {source}
            live={catchUp}
          />
        </RelationshipsStoryScope>
      {/snippet}
    </CallPreview>
  </CallStoryFrame>
</QueryClientProvider>
