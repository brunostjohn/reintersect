<script module lang="ts">
  import type { PublicLinkStateMetaOptions } from "./meta";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import PublicLinkStateView from "./PublicLinkStateView.svelte";

  const SHARE_ORIGIN = "https://shared.reintersect.com";

  const PAGE_PATH = "/post/Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

  interface StateStory {
    readonly state: PublicLinkStateMetaOptions["state"];
    readonly status: number;
  }

  const { Story } = defineMeta({
    title: "Share/Public link states",
    component: PublicLinkStateView,
    parameters: { layout: "fullscreen" },
  });

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };
  const LIGHT = { darkMode: { current: "light" } };
</script>

{#snippet screen({ state, status }: StateStory)}
  <div class="fixed inset-0 flex flex-col">
    <PublicLinkStateView {state} {status} shareOrigin={SHARE_ORIGIN} pagePath={PAGE_PATH} />
  </div>
{/snippet}

<Story name="Missing" asChild>{@render screen({ state: "Missing", status: 404 })}</Story>

<Story name="Unavailable" asChild>{@render screen({ state: "Unavailable", status: 503 })}</Story>

<Story name="Unexpected error" asChild>
  {@render screen({ state: "Unavailable", status: 500 })}
</Story>

<Story name="Light mode, missing" asChild parameters={LIGHT}>
  {@render screen({ state: "Missing", status: 404 })}
</Story>

<Story name="Light mode, unavailable" asChild parameters={LIGHT}>
  {@render screen({ state: "Unavailable", status: 503 })}
</Story>

<Story name="Phone, missing" asChild globals={PHONE}>
  {@render screen({ state: "Missing", status: 404 })}
</Story>

<Story name="Phone, unavailable" asChild globals={PHONE}>
  {@render screen({ state: "Unavailable", status: 503 })}
</Story>
