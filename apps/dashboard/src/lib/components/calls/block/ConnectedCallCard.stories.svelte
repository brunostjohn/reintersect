<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import CallsBlockPlayground from "./CallsBlockPlayground.svelte";
  import { callStateFixtures } from "./callFixtures";
  import { mirrorConnectionFixture, mirrorStateFixtures } from "./mirrorFixtures";

  const storyNow = Date.now();
  const mirrors = mirrorStateFixtures(storyNow);
  const calls = callStateFixtures(storyNow);
  const LIVE_LINK = mirrorConnectionFixture("active");
  const HOST_LEFT = mirrorConnectionFixture("disconnected");
  const READ_ONLY_COPY = { ...LIVE_LINK, status: "disconnected" };
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const LONG_HOST = {
    ...mirrors.live,
    title: "Quarterly pricing review and the partner onboarding checklist",
    originWorkspaceName: "Rocicorp International Holdings",
  };

  const expectJoin = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByRole("button", { name: m.calls_recap_join() })).toBeTruthy();
    await expect(canvas.getByText("Rocicorp")).toBeTruthy();
  };

  const expectDetached = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByText(m.connect_calls_card_detached())).toBeTruthy();
    await expect(canvas.queryByRole("button", { name: m.calls_recap_join() })).toBeNull();
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Connected call card",
    component: CallsBlockPlayground,
  });
</script>

<Story name="Loading renders nothing" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground state="loading" mirrors={[mirrors.live]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Error renders nothing" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground state="error" mirrors={[mirrors.live]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Empty renders nothing" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Live, hosted by the other workspace" asChild play={expectJoin}>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.live]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Live, nobody left" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.live_empty]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled with answers" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.scheduled]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Starting soon" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.scheduled_joinable]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended, writing the summary" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.ended_working]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended with a summary" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.ended_summary]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended without a transcript" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.ended_no_transcript]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended, summary failed" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.ended_failed]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended, recap deleted by the host" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.ended_recap_deleted]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Live, no longer shared" asChild play={expectDetached}>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.live]} connection={HOST_LEFT} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended summary, no longer shared" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[mirrors.ended_summary]} connection={HOST_LEFT} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Read-only copy" asChild play={expectDetached}>
  <AvatarDataStoryProvider>
    <CircleWritableStoryFrame writable={false}>
      <CallsBlockPlayground mirrors={[mirrors.scheduled_joinable]} connection={READ_ONLY_COPY} />
    </CircleWritableStoryFrame>
  </AvatarDataStoryProvider>
</Story>

<Story name="Beside this circle's own calls" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[calls.ended_summary, calls.scheduled]}
      mirrors={[mirrors.live, mirrors.ended_summary]}
      connection={LIVE_LINK}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Long title and workspace" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground mirrors={[LONG_HOST]} connection={LIVE_LINK} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Phone" asChild globals={PHONE}>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      width={360}
      mirrors={[mirrors.live, mirrors.scheduled, mirrors.ended_summary]}
      connection={LIVE_LINK}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Revealed from a notification" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[calls.ended_summary]}
      mirrors={[mirrors.ended_summary]}
      connection={LIVE_LINK}
      revealCallId={mirrors.ended_summary.id}
    />
  </AvatarDataStoryProvider>
</Story>
