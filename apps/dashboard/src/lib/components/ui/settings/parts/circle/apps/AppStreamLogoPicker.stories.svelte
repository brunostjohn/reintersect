<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AppStreamDialogsPlayground from "./AppStreamDialogsPlayground.svelte";
  import AppStreamLogoPicker from "./AppStreamLogoPicker.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Circle apps/Logo picker",
  });

  const LOGOS = [
    { slug: "github", name: "GitHub" },
    { slug: "linear", name: "Linear" },
    { slug: "sentry", name: "Sentry" },
    { slug: "vercel", name: "Vercel" },
    { slug: "stripe", name: "Stripe" },
    { slug: "slack", name: "Slack" },
    { slug: "notion", name: "Notion" },
  ];
</script>

<Story name="Closed">
  <AppStreamDialogsPlayground>
    <div class="p-6">
      <AppStreamLogoPicker onselect={() => {}} />
    </div>
  </AppStreamDialogsPlayground>
</Story>

<Story name="Open with results">
  <AppStreamDialogsPlayground logos={LOGOS}>
    <div class="p-6">
      <AppStreamLogoPicker open selectedSlug="github" onselect={() => {}} />
    </div>
  </AppStreamDialogsPlayground>
</Story>
