<script module lang="ts">
  import type { AppInvocationRow, BoardInvocationTarget } from "./types";

  const NO_INVOCATIONS: ReadonlyArray<AppInvocationRow> = [];
</script>

<script lang="ts">
  import { Array } from "effect";
  import AppInvocationStack from "./AppInvocationStack.svelte";
  import { useBoardAppInvocations } from "./boardInvocationsContext.svelte";
  import { isBoardInvocation } from "./invocationPresentation";

  interface Props {
    target: BoardInvocationTarget;
    class?: string;
  }

  const { target, class: className }: Props = $props();

  const open = useBoardAppInvocations();

  const invocations = $derived(
    Array.filter(
      target.kind === "post"
        ? (open?.forPost(target.id) ?? NO_INVOCATIONS)
        : (open?.forMessage(target.id) ?? NO_INVOCATIONS),
      isBoardInvocation,
    ),
  );
</script>

{#if invocations.length > 0}
  <AppInvocationStack {invocations} class={className} />
{/if}
