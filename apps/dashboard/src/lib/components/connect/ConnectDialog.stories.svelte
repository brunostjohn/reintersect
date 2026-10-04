<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConnectDialog from "./ConnectDialog.svelte";
  import ConnectionsPlayground from "./ConnectionsPlayground.svelte";
  import { STORY_TEAM_ID } from "./connectSettingsStoryFixtures";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle connections/Connect dialog",
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

<Story name="New connection">
  <ConnectionsPlayground>
    <ConnectDialog open teamId={STORY_TEAM_ID} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>

<Story name="Another invite">
  <ConnectionsPlayground>
    <ConnectDialog
      open
      teamId={STORY_TEAM_ID}
      connectionId="connection-story"
      onOpenChange={() => {}}
    />
  </ConnectionsPlayground>
</Story>

<Story name="Create fails">
  <ConnectionsPlayground failing>
    <ConnectDialog open teamId={STORY_TEAM_ID} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>

<Story name="Phone drawer" globals={phoneViewport}>
  <ConnectionsPlayground>
    <ConnectDialog open teamId={STORY_TEAM_ID} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>
