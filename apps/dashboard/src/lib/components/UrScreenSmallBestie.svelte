<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { MediaQuery } from "svelte/reactivity";
  import { dev } from "$lib/utils";

  const tooSmall = new MediaQuery("max-width: 1023px");
</script>

{#if !dev && tooSmall.current}
  <div
    class="fixed inset-0 z-50 flex items-center justify-center bg-background/75 backdrop-blur-lg backdrop-saturate-150"
  >
    <div class="flex max-w-screen-sm flex-col gap-2 rounded-lg p-4 text-center">
      <h1 class="text-2xl font-bold">{m.sidebar_chrome_screen_too_small_title()}</h1>

      <p class="text-sm text-muted-foreground">
        {m.sidebar_chrome_screen_too_small_description()}
      </p>
    </div>
  </div>
{/if}
