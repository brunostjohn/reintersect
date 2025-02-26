<script lang="ts">
  import { page } from "$app/state";
  import { Button } from "@reintersect/ui";
</script>

<main class="h-full w-full">
  {#if page.status === 404}
    <div class="flex h-full flex-col items-center justify-center">
      <h1 class="mb-2 text-4xl font-bold">Oops!</h1>
      <p class="text-lg">The page you're looking for doesn't exist.</p>
      <Button href="/" variant="link">Go back to the homepage</Button>
    </div>
  {:else}
    <div class="flex h-full flex-col items-center justify-center">
      <h1 class="text-4xl font-bold">Oops!</h1>
      <p class="text-lg">Something went wrong.</p>
    </div>
  {/if}
</main>
