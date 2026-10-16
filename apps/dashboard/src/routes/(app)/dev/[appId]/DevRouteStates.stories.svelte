<script module lang="ts">
  import Lock from "@lucide/svelte/icons/lock";
  import Terminal from "@lucide/svelte/icons/terminal";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DevNotice from "./DevNotice.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Developer apps/Playground states",
    parameters: { layout: "fullscreen" },
  });

  const FRAME =
    "mx-auto flex min-h-screen w-full max-w-5xl flex-col bg-background px-4 pb-16 pt-8 text-foreground sm:px-6";
</script>

<Story name="Loading" asChild>
  <main class={FRAME}>
    <p class="sr-only" role="status">{m.apps_playground_loading()}</p>
  </main>
</Story>

<Story name="Failed to load" asChild>
  <main class={FRAME}>
    <DevNotice
      icon={TriangleAlert}
      title={m.apps_playground_load_failed_title()}
      body={m.apps_playground_load_failed_body()}
    />
  </main>
</Story>

<Story name="Manifest unreadable" asChild>
  <main class={FRAME}>
    <DevNotice
      icon={TriangleAlert}
      title={m.apps_playground_manifest_unreadable_title()}
      body={m.apps_playground_manifest_unreadable_body()}
      devCommand
    />
  </main>
</Story>

<Story name="No dev install" asChild>
  <main class={FRAME}>
    <DevNotice
      icon={Terminal}
      title={m.apps_playground_no_install_title()}
      body={m.apps_playground_no_install_body()}
      devCommand
    />
  </main>
</Story>

<Story name="Apps turned off" asChild>
  <main class={FRAME}>
    <DevNotice
      icon={Lock}
      title={m.apps_playground_unavailable_title()}
      body={m.apps_playground_unavailable_body()}
    />
  </main>
</Story>
