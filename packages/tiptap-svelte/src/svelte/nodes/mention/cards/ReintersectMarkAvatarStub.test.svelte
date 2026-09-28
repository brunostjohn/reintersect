<script lang="ts">
  interface Props {
    class?: string;
    label?: string;
  }

  const { class: className, label }: Props = $props();
</script>

{#if label}
  <span
    data-testid="reintersect-mark-avatar"
    role="img"
    aria-label={label}
    class={className}
  ></span>
{:else}
  <span data-testid="reintersect-mark-avatar" aria-hidden="true" class={className}></span>
{/if}
