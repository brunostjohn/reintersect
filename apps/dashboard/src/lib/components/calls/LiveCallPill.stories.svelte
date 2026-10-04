<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { CALL_FIXTURE_NOW, callFixture } from "$lib/components/calls/block/callFixtures";
  import { callMirrorFixture } from "$lib/components/calls/block/mirrorFixtures";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import LiveCallPillPlayground from "./LiveCallPillPlayground.svelte";

  const HOUR = 3_600_000;

  const endedCall = (id: string, daysAgo: number) =>
    callFixture({
      id,
      status: "ended",
      presentCount: 0,
      startedAt: CALL_FIXTURE_NOW - daysAgo * 24 * HOUR,
      endedAt: CALL_FIXTURE_NOW - daysAgo * 24 * HOUR + HOUR,
      processingStatus: "ready",
    });

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Live call pill",
    component: LiveCallPillPlayground,
  });
</script>

<Story name="Live with three" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground calls={[callFixture({ presentCount: 3 })]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="No calls" asChild>
  <AvatarDataStoryProvider><LiveCallPillPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="One ended call" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground calls={[endedCall("call-ended", 2)]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Several calls with one live" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground
      calls={[
        callFixture({ presentCount: 2 }),
        endedCall("call-ended-1", 1),
        endedCall("call-ended-2", 6),
        callFixture({
          id: "call-scheduled",
          status: "scheduled",
          presentCount: 0,
          startedAt: null,
          scheduledFor: CALL_FIXTURE_NOW + 24 * HOUR,
        }),
      ]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Live call hosted by a connected workspace" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground mirrors={[callMirrorFixture({ presentCount: 2 })]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Hosted call with nobody left in it" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground mirrors={[callMirrorFixture({ presentCount: 0 })]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Loading renders nothing" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground
      calls={[callFixture({ presentCount: 3 })]}
      mirrors={[callMirrorFixture({ presentCount: 2 })]}
      state="loading"
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Error renders nothing" asChild>
  <AvatarDataStoryProvider>
    <LiveCallPillPlayground
      calls={[callFixture({ presentCount: 3 })]}
      mirrors={[callMirrorFixture({ presentCount: 2 })]}
      state="error"
    />
  </AvatarDataStoryProvider>
</Story>
