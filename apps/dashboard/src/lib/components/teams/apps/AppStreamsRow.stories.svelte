<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamsPlayground from "./AppStreamsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/App streams row",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10";
  const PHONE_FRAME = "w-full px-4 py-4";
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const JOINED_AT = Date.UTC(2026, 0, 1);
  const TOOLKITS = ["github", "linear", "sentry", "vercel", "stripe", "slack"];

  const streamAt = (index: number) => ({
    id: `stream-${index}`,
    name: `Stream ${index + 1}`,
    avatarKey: null,
    avatarUrl: null,
    avatarToolkitSlug: index % 7 === 6 ? null : TOOLKITS[index % TOOLKITS.length],
    createdAt: JOINED_AT - 1000,
    revokedAt: null,
    subscriptions: undefined,
  });

  const streams = (count: number) => Array.from({ length: count }, (_, index) => streamAt(index));

  const unseenRows = (count: number, streamCount: number) =>
    Array.from({ length: count }, (_, index) => {
      const activityAt = JOINED_AT + (index + 1) * 60_000;

      return {
        id: `post-${index}`,
        appStreamId: `stream-${index % streamCount}`,
        lastAppActivityAt: activityAt,
        counts: { lastAppEventAt: activityAt },
      };
    });
</script>

<Story name="Loading">
  <AppStreamsPlayground
    frame={FRAME}
    myMembershipCreatedAt={JOINED_AT}
    caption="Loading: reserves the apps row"
    streams="loading"
  />
</Story>

<Story name="Error">
  <AppStreamsPlayground
    frame={FRAME}
    myMembershipCreatedAt={JOINED_AT}
    caption="Error: shows the failed apps section"
    streams="error"
  />
</Story>

<Story name="Empty">
  <AppStreamsPlayground
    frame={FRAME}
    myMembershipCreatedAt={JOINED_AT}
    caption="No streams: renders nothing"
    streams={[]}
  />
</Story>

<Story name="OneStream">
  <AppStreamsPlayground frame={FRAME} myMembershipCreatedAt={JOINED_AT} streams={streams(1)} />
</Story>

<Story name="TwoStreams">
  <AppStreamsPlayground frame={FRAME} myMembershipCreatedAt={JOINED_AT} streams={streams(2)} />
</Story>

<Story name="ThreeStreams">
  <AppStreamsPlayground
    frame={FRAME}
    myMembershipCreatedAt={JOINED_AT}
    caption="Three streams: every avatar"
    streams={streams(3)}
    unseen={unseenRows(2, 3)}
  />
</Story>

<Story name="FourStreams">
  <AppStreamsPlayground
    frame={FRAME}
    myMembershipCreatedAt={JOINED_AT}
    caption="Four streams: two avatars and +2"
    streams={streams(4)}
  />
</Story>

<Story name="SixStreamsTwelveNew">
  <AppStreamsPlayground
    frame={FRAME}
    myMembershipCreatedAt={JOINED_AT}
    streams={streams(6)}
    unseen={unseenRows(12, 6)}
  />
</Story>

<Story name="TwentyStreams">
  <AppStreamsPlayground
    frame={FRAME}
    myMembershipCreatedAt={JOINED_AT}
    streams={streams(20)}
    unseen={unseenRows(100, 20)}
  />
</Story>

<Story name="HundredAndOneStreams">
  <AppStreamsPlayground
    frame={FRAME}
    myMembershipCreatedAt={JOINED_AT}
    caption="101 streams: two avatars and +99"
    streams={streams(101)}
  />
</Story>

<Story name="Phone" globals={PHONE_VIEWPORT}>
  <AppStreamsPlayground
    frame={PHONE_FRAME}
    myMembershipCreatedAt={JOINED_AT}
    caption="Twenty streams on a phone: two avatars and +18"
    streams={streams(20)}
    unseen={unseenRows(3, 20)}
  />
</Story>
