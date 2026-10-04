<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ExportInstructions from "./ExportInstructions.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Export instructions",
    component: ExportInstructions,
  });
</script>

<Story asChild name="Populated">
  <div class="w-[560px] bg-background p-4 text-foreground">
    <ExportInstructions sourceWorkspaceDomain="acme" windowDays={90} />
  </div>
</Story>

<Story asChild name="Thirty days">
  <div class="w-[560px] bg-background p-4 text-foreground">
    <ExportInstructions sourceWorkspaceDomain="acme" windowDays={30} />
  </div>
</Story>

<Story asChild name="Unknown domain">
  <div class="w-[343px] bg-background p-4 text-foreground">
    <ExportInstructions sourceWorkspaceDomain={null} windowDays={90} />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px] bg-background p-4 text-foreground">
    <ExportInstructions sourceWorkspaceDomain="acme" windowDays={90} />
  </div>
</Story>
