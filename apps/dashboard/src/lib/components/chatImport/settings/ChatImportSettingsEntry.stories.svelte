<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatImportSettingsEntry from "./ChatImportSettingsEntry.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat import/Settings entry",
    component: ChatImportSettingsEntry,
  });
</script>

<Story asChild name="Pointer to Imports">
  <div class="w-full max-w-xl bg-background p-4 text-foreground"><ChatImportSettingsEntry /></div>
</Story>
