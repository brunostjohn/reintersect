<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackPanelStoryProvider from "$lib/components/slackImport/story/SlackPanelStoryProvider.svelte";
  import KeepExportSwitch from "./KeepExportSwitch.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Keep export switch",
    component: KeepExportSwitch,
  });
</script>

<Story asChild name="On">
  <SlackPanelStoryProvider>
    {#snippet children()}
      <KeepExportSwitch importId="import-story" keepExport />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Off">
  <SlackPanelStoryProvider>
    {#snippet children()}
      <KeepExportSwitch importId="import-story" keepExport={false} />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Compact">
  <SlackPanelStoryProvider>
    {#snippet children()}
      <KeepExportSwitch importId="import-story" keepExport compact />
    {/snippet}
  </SlackPanelStoryProvider>
</Story>

<Story asChild name="Phone width">
  <SlackPanelStoryProvider>
    {#snippet children()}
      <div class="w-[343px]">
        <KeepExportSwitch importId="import-story" keepExport />
      </div>
    {/snippet}
  </SlackPanelStoryProvider>
</Story>
