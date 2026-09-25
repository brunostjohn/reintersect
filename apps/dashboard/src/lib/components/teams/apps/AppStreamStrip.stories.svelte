<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamStripPlayground from "./AppStreamStripPlayground.svelte";
  import { storyStream } from "./appStreamsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Apps/App stream strip",
    component: AppStreamStripPlayground,
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
  const TOOLKITS = ["github", "linear", "sentry", "vercel", "stripe", null];

  const mixed = [
    storyStream({ id: "stream-github", name: "GitHub", toolkit: "github" }),
    storyStream({ id: "stream-sentry", name: "Sentry", toolkit: "sentry", subscribed: false }),
    storyStream({ id: "stream-vercel", name: "Vercel", toolkit: "vercel" }),
    storyStream({ id: "stream-old-ci", name: "Old CI", revoked: true }),
  ];

  const twenty = Array.from({ length: 20 }, (_, index) =>
    storyStream({
      id: `stream-${index}`,
      name: `Stream ${index + 1}`,
      toolkit: TOOLKITS[index % TOOLKITS.length],
      subscribed: index % 5 !== 4,
    }),
  );

  const twentyCounts = Object.fromEntries(twenty.map((stream, index) => [stream.id, index * 7]));
</script>

<Story name="Loading" args={{ streams: "loading" }} />
<Story name="Error" args={{ streams: "error" }} />
<Story name="Empty" args={{ streams: [] }} />
<Story
  name="Populated"
  args={{ streams: mixed, counts: { "stream-github": 3, "stream-vercel": 120 } }}
/>
<Story
  name="Selected"
  args={{
    streams: mixed,
    counts: { "stream-vercel": 2 },
    initialSelectedId: "stream-github",
  }}
/>
<Story name="TwentyStreams" args={{ streams: twenty, counts: twentyCounts }} />
<Story
  name="Phone"
  args={{ streams: mixed, counts: { "stream-github": 3 } }}
  globals={PHONE_VIEWPORT}
/>
