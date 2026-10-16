<script lang="ts">
  import type { IntegrationManifestReference } from "$lib/components/editor/adapters/integrationManifest";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, syncShimmerPhase } from "@reintersect/ui";
  import { createQuery } from "@tanstack/svelte-query";
  import DevAlert from "./DevAlert.svelte";
  import DevReferenceCheck from "./DevReferenceCheck.svelte";
  import { playgroundReferenceOptions } from "./playgroundQueries";

  interface Props {
    installId: string;
    references: ReadonlyArray<IntegrationManifestReference>;
  }

  const { installId, references }: Props = $props();

  const fieldId = $props.id();

  let url = $state("");
  let submitted = $state<string>();
  let field = $state<HTMLInputElement | null>(null);

  const check = createQuery(() => ({
    ...playgroundReferenceOptions(installId, submitted ?? ""),
    enabled: submitted !== undefined,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  }));

  const submit = (event: SubmitEvent) => {
    event.preventDefault();

    const next = url.trim();

    if (next === "") {
      field?.focus();
      return;
    }
    if (next === submitted) void check.refetch();
    else submitted = next;
  };
</script>

<section class="flex min-w-0 flex-col gap-4" aria-labelledby="{fieldId}-heading">
  <h2 id="{fieldId}-heading" class="sr-only">{m.apps_playground_references_heading()}</h2>

  <form class="flex min-w-0 max-w-2xl flex-col gap-2" onsubmit={submit} novalidate>
    <label for={fieldId} class="text-pretty text-[13px] leading-5 text-muted-foreground">
      {m.apps_playground_references_description()}
    </label>
    <div class="flex min-w-0 items-center gap-2">
      <Input
        id={fieldId}
        bind:ref={field}
        type="url"
        inputmode="url"
        autocomplete="off"
        spellcheck="false"
        placeholder={m.apps_playground_references_url_placeholder()}
        bind:value={url}
        class="h-9 min-w-0 flex-1 font-mono md:text-[13px]"
      />
      <Button type="submit" variant="outline" class="h-9 shrink-0" disabled={check.isFetching}>
        {m.apps_playground_references_check()}
      </Button>
    </div>
  </form>

  {#if check.isError}
    <div class="max-w-2xl">
      <DevAlert title={m.apps_playground_references_check_failed()} />
    </div>
  {:else if check.data}
    <DevReferenceCheck {references} match={check.data.match} result={check.data.result} />
  {:else if check.isFetching}
    <p class="shimmer text-[13px]" role="status" {@attach syncShimmerPhase}>
      {m.apps_playground_references_checking()}
    </p>
  {/if}
</section>
