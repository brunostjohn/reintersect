<script lang="ts">
  import type { DebriefOpenKind, DebriefSource } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { isExternalSource } from "./debriefSources";

  interface Props {
    source: DebriefSource;
    onopen: (kind: DebriefOpenKind) => void;
  }

  const { source, onopen }: Props = $props();

  const external = $derived(isExternalSource(source));
</script>

{#if source.href !== null && source.kind !== "memory"}
  {@const kind = source.kind}
  <a
    href={source.href}
    target={external ? "_blank" : undefined}
    rel={external ? "noreferrer noopener" : undefined}
    title={source.description}
    class="inline-flex min-w-0 max-w-full items-center gap-0.5 rounded-sm transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={() => onopen(kind)}
  >
    <span class="min-w-0 truncate">{source.label}</span>
    <ArrowUpRight class="size-3 shrink-0" aria-hidden="true" />
  </a>
{:else}
  <span title={source.description} class="inline-flex min-w-0 max-w-full">
    <span class="min-w-0 truncate">{source.label}</span>
  </span>
{/if}
