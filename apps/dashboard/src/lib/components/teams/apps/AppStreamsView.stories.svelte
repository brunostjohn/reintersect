<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamsViewPlayground from "./AppStreamsViewPlayground.svelte";
  import { storyConversation, storyStream } from "./appStreamsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Apps/App streams view",
    component: AppStreamsViewPlayground,
    parameters: { layout: "fullscreen" },
  });

  const streams = [
    storyStream({ id: "stream-github", name: "GitHub", toolkit: "github" }),
    storyStream({ id: "stream-sentry", name: "Sentry", toolkit: "sentry", subscribed: false }),
  ];

  const incidents = storyStream({ id: "stream-incidents", name: "Incidents" });
  const populatedStreams = [...streams, incidents];
  const conversations = [
    storyConversation({
      id: "post-pr",
      stream: streams[0],
      title: "Add retry budget to the ingest worker (#1712)",
      body: ["Checks: 14 passed, 1 pending."],
      updates: 3,
    }),
    storyConversation({
      id: "post-incident",
      stream: incidents,
      title: "p95 latency above 800 ms on the sync endpoint",
      body: ["Triggered at 15:52 UTC."],
      minutesAgo: 12,
    }),
    storyConversation({
      id: "post-deploy",
      stream: streams[0],
      title: "Deploy failed on main",
      body: ["The build step exited with code 1."],
      promoted: true,
      minutesAgo: 30,
    }),
  ];
</script>

<Story name="Loading" args={{ streams: "loading" }} />
<Story
  name="Cached circle"
  args={{ streams: populatedStreams, conversations, circleLoading: true }}
/>
<Story name="Error" args={{ streams: "error" }} />
<Story name="ZeroStreamsMember" args={{ streams: [] }} />
<Story name="ZeroStreamsAdmin" args={{ streams: [], role: "admin" }} />
<Story name="NothingYet" args={{ streams, conversations: [] }} />
<Story name="Populated" args={{ streams: populatedStreams, conversations }} />
