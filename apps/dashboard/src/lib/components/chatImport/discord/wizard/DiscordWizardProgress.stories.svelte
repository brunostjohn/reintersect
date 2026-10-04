<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DiscordWizardProgress from "./DiscordWizardProgress.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Wizard progress",
    component: DiscordWizardProgress,
  });
</script>

<Story asChild name="Bot, connect">
  <div class="w-[640px]">
    <DiscordWizardProgress step="connect" source="oauth" />
  </div>
</Story>

<Story asChild name="Bot, announce">
  <div class="w-[640px]">
    <DiscordWizardProgress step="announce" source="oauth" />
  </div>
</Story>

<Story asChild name="Archive, extras">
  <div class="w-[640px]">
    <DiscordWizardProgress step="extras" source="export" />
  </div>
</Story>

<Story asChild name="Done">
  <div class="w-[640px]">
    <DiscordWizardProgress step="done" source="oauth" />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]">
    <DiscordWizardProgress step="people" source="oauth" />
  </div>
</Story>
