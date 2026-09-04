<script lang="ts">
  import { integrationLabelForSlug } from "@reintersect/effect/schema";
  import { Button } from "@reintersect/ui";
  import { Option } from "effect";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { useTitle } from "$lib/hooks";

  const providerLabel = $derived(
    Option.fromNullable(page.url.searchParams.get("provider")).pipe(
      Option.flatMap(integrationLabelForSlug),
      Option.getOrNull,
    ),
  );

  const heading = $derived(providerLabel === null ? "Connected" : `${providerLabel} connected`);

  useTitle((titleStore) => {
    titleStore.title =
      providerLabel === null ? "Connected | Reintersect" : `${providerLabel} | Reintersect`;
  });

  onMount(() => {
    window.close();
  });
</script>

<div class="flex min-h-full w-full items-center justify-center px-4 py-16">
  <div class="w-full max-w-sm rounded-lg border border-border/70 p-6 text-center">
    <h1 class="text-lg font-semibold">{heading}</h1>
    <p class="mt-2 text-sm text-muted-foreground">You can close this tab.</p>
    <Button variant="ghost" size="sm" class="mt-4 text-muted-foreground" href="/onboarding/tools">
      Back to tools
    </Button>
  </div>
</div>
