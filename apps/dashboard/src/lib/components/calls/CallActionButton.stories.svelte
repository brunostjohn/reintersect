<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import { callFixture } from "$lib/components/calls/block/callFixtures";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import CallActionButtonPlayground from "./CallActionButtonPlayground.svelte";

  const HOUR = 60 * 60_000;

  const live = callFixture({ startedAt: Date.now() - 24 * 60_000 });
  const scheduledLater = callFixture({
    status: "scheduled",
    startedAt: null,
    presentCount: 0,
    scheduledFor: Date.now() + 26 * HOUR,
    durationMinutes: 30,
  });
  const scheduledSoon = callFixture({
    status: "scheduled",
    startedAt: null,
    presentCount: 0,
    scheduledFor: Date.now() + 10 * 60_000,
    durationMinutes: 30,
  });

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Call action button",
    component: CallActionButtonPlayground,
  });
</script>

<Story name="No call" asChild>
  <AvatarDataStoryProvider><CallActionButtonPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Live with three" asChild>
  <AvatarDataStoryProvider><CallActionButtonPlayground calls={[live]} /></AvatarDataStoryProvider>
</Story>

<Story name="Scheduled outside window" asChild>
  <AvatarDataStoryProvider>
    <CallActionButtonPlayground calls={[scheduledLater]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled inside window" asChild>
  <AvatarDataStoryProvider>
    <CallActionButtonPlayground calls={[scheduledSoon]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Floating" asChild>
  <AvatarDataStoryProvider>
    <CallActionButtonPlayground calls={[live]} variant="floating" />
  </AvatarDataStoryProvider>
</Story>

<Story
  name="Menu open"
  asChild
  play={async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
  }}
>
  <AvatarDataStoryProvider>
    <CallActionButtonPlayground calls={[scheduledLater]} />
  </AvatarDataStoryProvider>
</Story>
