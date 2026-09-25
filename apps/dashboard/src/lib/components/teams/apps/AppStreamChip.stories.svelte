<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamChipPlayground from "./AppStreamChipPlayground.svelte";
  import { storyStream } from "./appStreamsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Apps/App stream chip",
    component: AppStreamChipPlayground,
    parameters: { layout: "fullscreen" },
  });

  const github = storyStream({ id: "stream-github", name: "GitHub", toolkit: "github" });
  const sentry = storyStream({
    id: "stream-sentry",
    name: "Sentry",
    toolkit: "sentry",
    subscribed: false,
  });
  const oldCi = storyStream({ id: "stream-old-ci", name: "Old CI", revoked: true });
</script>

<Story name="Default" args={{ stream: github, count: 3 }} />
<Story name="Selected" args={{ stream: github, selected: true }} />
<Story name="Unsubscribed" args={{ stream: sentry }} />
<Story name="Revoked" args={{ stream: oldCi }} />
<Story name="CappedCount" args={{ stream: github, count: 100 }} />
