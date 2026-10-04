<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ConnectionsPlayground from "./ConnectionsPlayground.svelte";
  import { STORY_REINTERSECT_PEER, STORY_SLACK_PEER } from "./connectSettingsStoryFixtures";
  import DisconnectDialog from "./DisconnectDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle connections/Disconnect dialog",
    parameters: { layout: "fullscreen" },
  });
</script>

<Story name="Slack peer">
  <ConnectionsPlayground>
    <DisconnectDialog open peer={STORY_SLACK_PEER} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>

<Story name="Reintersect peer">
  <ConnectionsPlayground>
    <DisconnectDialog open peer={STORY_REINTERSECT_PEER} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>

<Story name="Disconnect fails">
  <ConnectionsPlayground failing>
    <DisconnectDialog open peer={STORY_SLACK_PEER} onOpenChange={() => {}} />
  </ConnectionsPlayground>
</Story>
