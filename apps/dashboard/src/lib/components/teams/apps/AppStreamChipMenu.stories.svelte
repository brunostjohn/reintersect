<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamChipMenuPlayground from "./AppStreamChipMenuPlayground.svelte";
  import { storyStream } from "./appStreamsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Apps/App stream chip menu",
    component: AppStreamChipMenuPlayground,
    parameters: { layout: "fullscreen" },
  });

  const github = storyStream({ id: "stream-github", name: "GitHub", toolkit: "github" });
  const sentry = storyStream({ id: "stream-sentry", name: "Sentry", subscribed: false });
  const oldCi = storyStream({ id: "stream-old-ci", name: "Old CI", revoked: true });
</script>

<Story name="Subscribed" args={{ stream: github }} />
<Story name="Unsubscribed" args={{ stream: sentry }} />
<Story name="Revoked" args={{ stream: oldCi }} />

<Story name="Member hides settings" args={{ stream: github, role: "member" }} />
<Story name="Permissions loading" args={{ stream: github, state: "loading" }} />
<Story name="Permissions error" args={{ stream: github, state: "error" }} />
<Story name="No membership" args={{ stream: github, state: "empty" }} />
