<script module lang="ts">
  import type { ModelShareReserve } from "@reintersect/effect/schema";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReserveControlStoryHost from "./ReserveControlStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Keep for me",
    parameters: { layout: "fullscreen" },
  });

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

{#snippet control(initial: ModelShareReserve)}
  <main class="min-h-screen bg-background p-6 text-foreground sm:p-10">
    <div class="mx-auto w-full max-w-md">
      <ReserveControlStoryHost {initial} />
    </div>
  </main>
{/snippet}

<Story name="Keeps a quarter">{@render control(25)}</Story>

<Story name="Keeps half">{@render control(50)}</Story>

<Story name="Keeps three quarters">{@render control(75)}</Story>

<Story name="Keeps half on a phone" globals={PHONE_VIEWPORT}>{@render control(50)}</Story>
