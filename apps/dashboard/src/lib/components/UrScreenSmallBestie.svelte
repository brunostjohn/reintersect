<script lang="ts">
  import { dev } from "$app/environment";
  import { MediaQuery } from "svelte/reactivity";

  const tooSmall = new MediaQuery("max-width: 1023px");
</script>

{#if !dev && tooSmall.current}
  <div
    class="bg-background/75 fixed inset-0 z-50 flex items-center justify-center backdrop-blur-lg backdrop-saturate-150"
  >
    <div class="flex max-w-screen-sm flex-col gap-2 rounded-lg p-4 text-center">
      <h1 class="text-2xl font-bold">Your screen is too small.</h1>

      <p class="text-muted-foreground text-sm">
        We're working hard on making this app work on mobile and smaller screens. For now, please
        make your window larger or use a larger screen.
      </p>
    </div>
  </div>
{/if}
