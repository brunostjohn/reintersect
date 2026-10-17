<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { DevAppNotices } from "$lib/components/apps/playground";

  const { Story } = defineMeta({
    title: "Dashboard/Developer apps/Playground states",
    parameters: { layout: "fullscreen" },
  });

  const FRAME =
    "mx-auto flex min-h-screen w-full max-w-5xl flex-col bg-background px-4 pb-16 pt-8 text-foreground sm:px-6";
</script>

<Story name="Loading" asChild>
  <main class={FRAME}><DevAppNotices status="loading" /></main>
</Story>

<Story name="Failed to load" asChild>
  <main class={FRAME}><DevAppNotices status="failed" /></main>
</Story>

<Story name="Manifest unreadable" asChild>
  <main class={FRAME}><DevAppNotices status="unreadable" /></main>
</Story>

<Story name="No dev install" asChild>
  <main class={FRAME}><DevAppNotices status="noInstall" /></main>
</Story>

<Story name="Apps turned off" asChild>
  <main class={FRAME}><DevAppNotices status="unavailable" /></main>
</Story>
