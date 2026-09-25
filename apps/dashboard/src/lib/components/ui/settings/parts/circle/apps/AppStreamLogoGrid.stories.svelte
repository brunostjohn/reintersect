<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamLogoGrid from "./AppStreamLogoGrid.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle apps/Logo grid",
  });

  const TOOLKITS = [
    { slug: "github", name: "GitHub" },
    { slug: "linear", name: "Linear" },
    { slug: "sentry", name: "Sentry" },
    { slug: "vercel", name: "Vercel" },
    { slug: "stripe", name: "Stripe" },
    { slug: "slack", name: "Slack" },
    { slug: "notion", name: "Notion" },
    { slug: "gitlab", name: "GitLab" },
  ];
</script>

<Story name="Loading">
  {@render grid({ status: "loading", toolkits: [], search: "", onselect: () => {} })}
</Story>

<Story name="Error">
  {@render grid({ status: "error", toolkits: [], search: "", onselect: () => {} })}
</Story>

<Story name="Empty">
  {@render grid({ status: "ready", toolkits: [], search: "pagerduty", onselect: () => {} })}
</Story>

<Story name="Populated">
  {@render grid({
    status: "ready",
    toolkits: TOOLKITS,
    search: "",
    selectedSlug: "github",
    onselect: () => {},
  })}
</Story>

{#snippet grid(props: ComponentProps<typeof AppStreamLogoGrid>)}
  <div class="w-[17rem] rounded-xl border bg-background p-2 text-foreground">
    <AppStreamLogoGrid {...props} />
  </div>
{/snippet}
