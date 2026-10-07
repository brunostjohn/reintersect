<script lang="ts">
  import type { StoredConnectorCallView, StoredToolOutputView } from "./types";
  import CircleCheckIcon from "@lucide/svelte/icons/circle-check";
  import TriangleAlertIcon from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";
  import { InteractiveCodeBlock } from "@reintersect/tiptap-svelte";
  import { Array, Option } from "effect";
  import { presentToolProvider } from "$lib/components/agents/parts/activity";
  import { useToolProviders } from "$lib/components/agents/parts/useToolProviders.svelte";
  import WebSearchSources from "./WebSearchSources.svelte";

  interface Props {
    output: StoredToolOutputView;
    sources?: boolean;
  }

  const { output, sources = true }: Props = $props();

  const toolSlugs = $derived(
    output.kind === "connector"
      ? Array.filterMap(output.calls, ({ toolSlug }) => Option.fromNullable(toolSlug))
      : [],
  );
  const toolProviders = useToolProviders(() => toolSlugs);

  const appNameOf = (toolSlug: string) =>
    Option.map(
      Option.flatMap(
        Array.findFirst(toolProviders.entries, (entry) => entry.toolSlug === toolSlug),
        ({ metadata }) => Option.fromNullable(metadata),
      ),
      (provider) => presentToolProvider(provider).name,
    );

  const callTitle = (call: StoredConnectorCallView) =>
    Option.getOrElse(Option.flatMap(Option.fromNullable(call.toolSlug), appNameOf), () =>
      m.agents_activity_stored_output_call({ position: call.index + 1 }),
    );
</script>

{#snippet connectorCall(call: StoredConnectorCallView)}
  <li class="grid grid-cols-[0.875rem_minmax(0,1fr)] gap-x-2 px-3 py-2" data-stored-output-call>
    <span class="flex h-5 items-center">
      {#if call.successful}
        <CircleCheckIcon class="text-muted-foreground size-3.5" aria-hidden="true" />
        <span class="sr-only">{m.agents_activity_stored_output_call_worked()}</span>
      {:else}
        <TriangleAlertIcon class="text-destructive size-3.5" aria-hidden="true" />
        <span class="sr-only">{m.agents_activity_stored_output_call_failed()}</span>
      {/if}
    </span>
    <div class="min-w-0">
      <p class="flex min-w-0 items-baseline gap-2 leading-5">
        <span class="text-foreground/90 truncate">{callTitle(call)}</span>
        {#if call.itemCount !== undefined}
          <span class="text-muted-foreground shrink-0 tabular-nums">
            {m.agents_activity_stored_output_items({ count: call.itemCount })}
          </span>
        {/if}
      </p>
      {#if call.error}
        <p class="text-muted-foreground mt-0.5 font-mono break-words whitespace-pre-wrap">
          {call.error}
        </p>
      {/if}
      {#if sources && call.sources.length > 0}
        <div class="mt-1.5">
          <WebSearchSources sources={call.sources} />
        </div>
      {:else if call.preview}
        <p
          class="text-muted-foreground/80 mt-0.5 line-clamp-3 font-mono text-[11px] leading-4 break-all"
        >
          {call.preview}
        </p>
      {/if}
    </div>
  </li>
{/snippet}

{#if output.kind === "preview"}
  <InteractiveCodeBlock language="plaintext" content={output.preview} />
{:else if output.error || output.calls.length > 0}
  <div class="bg-muted/30 overflow-hidden rounded-md border text-xs" data-stored-connector-output>
    {#if output.error}
      <p
        class="text-muted-foreground px-3 py-2 font-mono break-words whitespace-pre-wrap"
        class:border-b={output.calls.length > 0}
      >
        {output.error}
      </p>
    {/if}
    {#if output.calls.length > 0}
      <ul class="divide-y">
        {#each output.calls as call (call.index)}
          {@render connectorCall(call)}
        {/each}
      </ul>
    {/if}
  </div>
{/if}
