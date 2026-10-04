<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    name: string;
    accessibleLabel: string;
    onDetailsActiveChange?: (active: boolean) => void;
    trigger: Snippet<[Record<string, unknown>]>;
    details: Snippet;
  }

  const { accessibleLabel, onDetailsActiveChange, trigger, details }: Props = $props();
</script>

{@render trigger({
  "aria-label": accessibleLabel,
  onpointerenter: () => onDetailsActiveChange?.(true),
})}
<div role="dialog">{@render details()}</div>
