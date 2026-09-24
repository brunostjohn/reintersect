<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import NoPermission from "./NoPermission.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Notifications/Enable notifications",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10";
  const noop = () => undefined;
</script>

<Story name="Waiting for a choice">
  <main class="min-h-screen bg-background text-foreground">
    <div class={FRAME}>
      <NoPermission dismiss={noop} enable={noop} isPending={false} />
    </div>
  </main>
</Story>

<Story name="Enabling">
  <main class="min-h-screen bg-background text-foreground">
    <div class={FRAME}>
      <NoPermission dismiss={noop} enable={noop} isPending />
    </div>
  </main>
</Story>
