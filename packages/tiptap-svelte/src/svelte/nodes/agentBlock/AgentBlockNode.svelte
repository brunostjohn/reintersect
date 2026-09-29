<script lang="ts">
  import type { AgentBlockKind } from "@reintersect/tiptap/isomorphic";
  import type { AgentBlockAdapter } from "./adapter.ts";
  import { decodeAgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import { Either } from "effect";
  import { useRichContentInteractive } from "#svelte/richContentInteractive.ts";
  import AgentBlockFallback from "./AgentBlockFallback.svelte";
  import AgentBlockFrame from "./AgentBlockFrame.svelte";
  import { useOptionalAgentBlockAdapter } from "./adapter.ts";

  interface Props {
    kind?: unknown;
    id?: unknown;
  }

  const { kind, id }: Props = $props();

  const interactive = useRichContentInteractive();
  const adapter = useOptionalAgentBlockAdapter();

  const BODY_KEYS = {
    run: "Run",
    decision: "Decision",
    chat: "Chat",
  } satisfies Record<AgentBlockKind, keyof AgentBlockAdapter>;

  const attrs = $derived(Either.getOrUndefined(decodeAgentBlockAttrs({ kind, id })));
  const Body = $derived(attrs && adapter?.[BODY_KEYS[attrs.kind]]);
  const bordered = $derived(attrs?.kind !== "run" || !Body);
</script>

{#if attrs}
  <AgentBlockFrame kind={attrs.kind} id={attrs.id} {bordered}>
    {#if Body}
      <Body id={attrs.id} live={interactive.current} />
    {:else}
      <AgentBlockFallback kind={attrs.kind} />
    {/if}
  </AgentBlockFrame>
{/if}
