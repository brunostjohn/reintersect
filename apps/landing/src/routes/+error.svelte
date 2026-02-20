<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { page } from "$app/state";
</script>

<main class="h-full w-full">
  {#if page.status === 404}
    <div class="flex h-full flex-col items-center justify-center p-4">
      <h1 class="mb-2 text-center font-serif text-4xl font-bold">
        We couldn't find what you're looking for.
      </h1>
      <Button href="/" variant="link">Go back to the homepage</Button>
    </div>
  {:else}
    <div class="flex h-full flex-col items-center justify-center p-4">
      <h1 class="text-center font-serif text-4xl font-bold">Something didn't work as expected.</h1>
      <p class="text-lg">Please try again later.</p>
    </div>
  {/if}
</main>
