<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    id: string;
    label: string;
    serializedType: string;
    typeLabel: string;
    accessibleLabel?: string;
    contextLabel?: string | null;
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
    chip,
    details,
  }: Props = $props();
</script>

<button
  type="button"
  class="mention-chip"
  data-id={id}
  data-text={label}
  data-mention-type={serializedType}
  data-mention-context={contextLabel ?? undefined}
  aria-label={`${typeLabel} mention: ${accessibleLabel}`}
>
  {@render chip()}
</button>
<div role="dialog" aria-label={`${accessibleLabel} mention details`}>
  {@render details()}
</div>
