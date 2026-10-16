<script lang="ts">
  import type { IntegrationReferenceUrlResult } from "@reintersect/backend/client";
  import type { IntegrationManifestReference } from "$lib/components/editor/adapters/integrationManifest";
  import { m } from "@reintersect/copy/messages";
  import { Array, Option, Record } from "effect";
  import DevReferenceResult from "./DevReferenceResult.svelte";

  interface PlaygroundReferenceMatch {
    readonly kind: string;
    readonly patternId: string;
    readonly params: { readonly [name: string]: string };
  }

  interface Props {
    references: ReadonlyArray<IntegrationManifestReference>;
    match: PlaygroundReferenceMatch | null;
    result: IntegrationReferenceUrlResult | null;
  }

  const { references, match, result }: Props = $props();

  const kindTitle = $derived(
    match
      ? Option.match(
          Array.findFirst(references, (entry) => entry.kind === match.kind),
          { onNone: () => match.kind, onSome: (entry) => entry.title },
        )
      : undefined,
  );
  const params = $derived(match ? Record.toEntries(match.params) : []);
</script>

<div class="grid min-w-0 gap-x-8 gap-y-6 @2xl/playground:grid-cols-2">
  <div class="flex min-w-0 flex-col gap-2">
    <h3 class="text-xs font-medium text-muted-foreground">
      {m.apps_playground_references_match_heading()}
    </h3>
    {#if match}
      <dl
        class="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1.5 text-[13px] leading-5"
      >
        <dt class="text-muted-foreground">{m.apps_playground_references_kind()}</dt>
        <dd class="min-w-0 [overflow-wrap:anywhere]">
          {kindTitle}
          <code class="ms-1 font-mono text-xs text-muted-foreground">{match.kind}</code>
        </dd>
        <dt class="text-muted-foreground">{m.apps_playground_references_pattern()}</dt>
        <dd class="min-w-0 break-all font-mono text-xs">{match.patternId}</dd>
        <dt class="text-muted-foreground">{m.apps_playground_references_params()}</dt>
        <dd class="min-w-0">
          {#if params.length === 0}
            <span class="text-muted-foreground">{m.apps_playground_references_no_params()}</span>
          {:else}
            <ul class="flex flex-col gap-0.5 font-mono text-xs leading-5">
              {#each params as [name, value] (name)}
                <li class="break-all"><span class="text-muted-foreground">{name}</span> {value}</li>
              {/each}
            </ul>
          {/if}
        </dd>
      </dl>
    {:else}
      <p class="text-pretty text-[13px] text-muted-foreground">
        {m.apps_playground_references_no_match()}
      </p>
    {/if}
  </div>
  <DevReferenceResult {result} />
</div>
