<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackImportSettingsEntry from "./SlackImportSettingsEntry.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Settings entry",
    component: SlackImportSettingsEntry,
  });
</script>

<Story asChild name="Pointer to Imports">
  <div class="w-full max-w-xl bg-background p-4 text-foreground"><SlackImportSettingsEntry /></div>
</Story>
