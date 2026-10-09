<script lang="ts">
  import { numberAttr, stringAttr } from "#attrs.ts";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const label = $derived(stringAttr(attributes.label));
  const value = $derived(numberAttr(attributes.value));
</script>

{#if label !== undefined && value !== undefined}
  <p class="text-muted-foreground">{label}: {value}</p>
{/if}
