<script lang="ts">
  import { numberAttr, stringAttr } from "$lib/components/agents/mdx/attrs";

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
