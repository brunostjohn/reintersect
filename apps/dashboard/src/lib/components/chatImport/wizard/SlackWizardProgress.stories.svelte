<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackWizardProgress from "./SlackWizardProgress.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Wizard progress",
    component: SlackWizardProgress,
  });
</script>

<Story asChild name="Connect">
  <div class="w-[560px]"><SlackWizardProgress step="connect" /></div>
</Story>

<Story asChild name="People">
  <div class="w-[560px]"><SlackWizardProgress step="people" /></div>
</Story>

<Story asChild name="History">
  <div class="w-[560px]"><SlackWizardProgress step="export" /></div>
</Story>

<Story asChild name="Done">
  <div class="w-[560px]"><SlackWizardProgress step="done" /></div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]"><SlackWizardProgress step="announce" /></div>
</Story>
