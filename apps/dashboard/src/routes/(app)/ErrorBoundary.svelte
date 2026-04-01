<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { dev } from "$lib/utils";

  interface Props {
    error: unknown;
    reset: () => void;
  }

  const { error, reset }: Props = $props();
</script>

<div class="mx-auto mt-12 flex max-w-screen-md flex-col gap-2 p-4">
  <h1 class="text-center text-2xl font-bold">Something went wrong.</h1>
  <p class="mb-4 text-center text-sm text-muted-foreground">
    Reintersect has encountered an error. Please press the button below to try again.
  </p>
  <pre class="mb-2 overflow-x-auto rounded-md bg-muted p-4 text-xs"><code
      >{error && typeof error === "object" && "message" in error
        ? error.message
        : "Unknown error"}</code
    ></pre>
  {#if dev}
    <pre class="overflow-x-auto rounded-md bg-muted p-4"><code
        >{JSON.stringify(error, null, 2)}</code
      ></pre>
  {/if}
  <Button variant="outline" class="mx-auto mt-4 w-fit" onclick={reset}>Try again</Button>
</div>
