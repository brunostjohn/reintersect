<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { CALL_FIXTURE_NOW, callFixture } from "$lib/components/calls/block/callFixtures";
  import { mirrorStateFixtures } from "$lib/components/calls/block/mirrorFixtures";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import LiveCallPillPlayground from "./LiveCallPillPlayground.svelte";

  const HOUR = 3_600_000;

  const hosted = mirrorStateFixtures(CALL_FIXTURE_NOW);

  const endedCall = (id: string, daysAgo: number) =>
    callFixture({
      id,
      status: "ended",
      presentCount: 0,
      startedAt: CALL_FIXTURE_NOW - daysAgo * 24 * HOUR,
      endedAt: CALL_FIXTURE_NOW - daysAgo * 24 * HOUR + HOUR,
      processingStatus: "ready",
    });

  const ownCalls = [endedCall("call-ended-1", 1), endedCall("call-ended-2", 6)];

  const hostedCalls = [hosted.ended_summary, hosted.scheduled];

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Calls count chip",
    component: LiveCallPillPlayground,
  });
</script>

<Story name="Own calls" asChild>
  <AvatarDataStoryProvider><LiveCallPillPlayground calls={ownCalls} /></AvatarDataStoryProvider>
</Story>

<Story name="Own calls and calls hosted elsewhere" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground calls={ownCalls} mirrors={hostedCalls} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Only calls hosted elsewhere" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground mirrors={hostedCalls} />
  </AvatarDataStoryProvider>
</Story>

<Story name="No calls renders nothing" asChild>
  <AvatarDataStoryProvider><LiveCallPillPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Loading renders nothing" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground calls={ownCalls} mirrors={hostedCalls} state="loading" />
  </AvatarDataStoryProvider>
</Story>

<Story name="Error renders nothing" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground calls={ownCalls} mirrors={hostedCalls} state="error" />
  </AvatarDataStoryProvider>
</Story>
