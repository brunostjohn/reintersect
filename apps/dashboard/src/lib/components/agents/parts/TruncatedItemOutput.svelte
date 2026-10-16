<script lang="ts">
  import type { ConnectorExecuteTruncation } from "@reintersect/database/agentTranscript";
  import { m } from "@reintersect/copy/messages";
  import { InteractiveCodeBlock } from "@reintersect/tiptap-svelte";
  import { Option } from "effect";
  import { useChainItemStoredOutput } from "./itemDetail";
  import { truncatedOutputBlock } from "./multiExecuteDetail";
  import StoredOutputState from "./StoredOutputState.svelte";

  interface Props {
    partIndex: number;
    truncated: ConnectorExecuteTruncation;
    partOutput: unknown;
  }

  const { partIndex, truncated, partOutput }: Props = $props();

  let requested = $state(false);

  const fullOutputId = $derived(Option.fromNullable(truncated.fullOutputId));
  const loadable = $derived(Option.isSome(fullOutputId));
  const inline = $derived(
    Option.flatMap(fullOutputId, (id) => truncatedOutputBlock(partOutput, id)),
  );
  const stored = useChainItemStoredOutput(() => ({
    partIndex,
    enabled: loadable && requested && Option.isNone(inline),
  }));

  const fetched = $derived(Option.flatMap(stored, ({ output }) => output));
  const block = $derived(
    requested
      ? Option.getOrUndefined(
          Option.orElse(inline, () =>
            Option.flatMap(fetched, (output) =>
              Option.flatMap(fullOutputId, (id) => truncatedOutputBlock(output, id)),
            ),
          ),
        )
      : undefined,
  );
  const failed = $derived(Option.exists(stored, (output) => output.failed));
  const missing = $derived(requested && Option.isSome(fetched) && block === undefined);
  const loading = $derived(requested && block === undefined && !(failed || missing));
  const available = $derived(!loadable || Option.isSome(inline) || Option.isSome(stored));

  const retry = () =>
    Option.match(stored, { onNone: () => undefined, onSome: (output) => output.retry() });
</script>

{#if available}
  <div class="mt-2 flex flex-col gap-2" data-truncated-output>
    {#if block}
      <InteractiveCodeBlock language={block.language} content={block.content} />
    {:else}
      <p class="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs leading-5">
        <span>{m.agents_activity_connector_item_truncated()}</span>
        {#if loadable && !(failed || missing)}
          <button
            type="button"
            class="text-foreground hover:text-foreground/80 underline underline-offset-2 disabled:no-underline disabled:opacity-70"
            disabled={loading}
            aria-busy={loading || undefined}
            onclick={() => (requested = true)}
          >
            {loading
              ? m.agents_activity_stored_output_loading()
              : m.agents_activity_connector_item_show_full_output()}
          </button>
        {/if}
      </p>
      {#if failed}
        <StoredOutputState status="error" onRetry={retry} />
      {/if}
    {/if}
  </div>
{/if}
