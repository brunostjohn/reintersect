<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    id: string;
    label: string;
    serializedType: string;
    typeLabel: string;
    accessibleLabel?: string;
    contextLabel?: string | null;
    href?: string;
    onDetailsActiveChange?: (active: boolean) => void;
    chip: Snippet;
    details: Snippet;
  }

  const {
    id,
    label,
    serializedType,
    typeLabel,
    accessibleLabel = label,
    contextLabel,
    href,
    onDetailsActiveChange,
    chip,
    details,
  }: Props = $props();
</script>

<a
  {href}
  draggable="false"
  class="mention-chip"
  data-id={id}
  data-text={label}
  data-mention-type={serializedType}
  data-mention-context={contextLabel ?? undefined}
  aria-label={`${typeLabel} mention: ${accessibleLabel}`}
  onpointerenter={() => onDetailsActiveChange?.(true)}
  onpointerleave={() => onDetailsActiveChange?.(false)}
  onfocus={() => onDetailsActiveChange?.(true)}
  onblur={() => onDetailsActiveChange?.(false)}
>
  {@render chip()}
</a>
<div role="dialog" aria-label={`${accessibleLabel} mention details`}>
  {@render details()}
</div>
