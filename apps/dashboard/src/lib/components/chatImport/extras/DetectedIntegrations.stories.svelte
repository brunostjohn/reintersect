<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DetectedIntegrations from "./DetectedIntegrations.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Detected integrations",
    component: DetectedIntegrations,
  });

  const INTEGRATIONS = [
    { slug: "github", name: "GitHub", source: "bot" },
    { slug: "google-drive", name: "Google Drive", source: "log" },
    { slug: "linear", name: "Linear", source: "log" },
    { slug: "notion", name: "Notion", source: "bot" },
  ] as const;
</script>

<Story asChild name="Populated">
  <div class="w-[560px] bg-background p-4 text-foreground">
    <DetectedIntegrations provider="slack" integrations={INTEGRATIONS} />
  </div>
</Story>

<Story asChild name="Empty">
  <div class="w-[560px] bg-background p-4 text-foreground">
    <DetectedIntegrations provider="slack" integrations={[]} />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px] bg-background p-4 text-foreground">
    <DetectedIntegrations provider="slack" integrations={INTEGRATIONS} />
  </div>
</Story>

<Story asChild name="Discord">
  <div class="w-[560px] bg-background p-4 text-foreground">
    <DetectedIntegrations provider="discord" integrations={INTEGRATIONS} />
  </div>
</Story>
