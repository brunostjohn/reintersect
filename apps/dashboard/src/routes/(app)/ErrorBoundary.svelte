<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { captureException } from "@sentry/sveltekit";
  import { onMount } from "svelte";
  import { analytics } from "$lib/analytics";
  import { dev } from "$lib/utils";

  interface Props {
    error: unknown;
    reset: () => void;
  }

  const { error, reset }: Props = $props();

  const normalizedError = $derived(error instanceof Error ? error : new Error(String(error)));
  const errorName = $derived(normalizedError.name ?? "UnknownError");
  const errorMessage = $derived(normalizedError.message ?? m.common_feedback_unknown_error());

  onMount(() => {
    const route = location.pathname;

    analytics.capture("error_boundary_shown", {
      failure_category: "render",
    });

    captureException(error, {
      contexts: {
        errorBoundary: {
          component: "AppErrorBoundary",
          errorMessage,
          errorName,
          route,
        },
      },
    });
  });
</script>

<div class="mx-auto mt-12 flex max-w-screen-md flex-col gap-2 p-4">
  <h1 class="text-center text-2xl font-bold">{m.common_feedback_something_went_wrong()}</h1>
  <p class="mb-4 text-center text-sm text-muted-foreground">
    {m.errors_boundary_description()}
  </p>
  <pre
    class="mb-2 overflow-x-auto rounded-md bg-muted p-4 text-xs"
  ><code>{errorMessage}</code></pre>
  {#if dev}
    <pre class="overflow-x-auto rounded-md bg-muted p-4"><code
        >{JSON.stringify(error, null, 2)}</code
      ></pre>
  {/if}
  <Button variant="outline" class="mx-auto mt-4 w-fit" onclick={reset}
    >{m.common_actions_try_again()}</Button
  >
</div>
