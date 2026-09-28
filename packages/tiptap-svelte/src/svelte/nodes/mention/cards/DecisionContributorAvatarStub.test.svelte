<script lang="ts">
  interface Props {
    id: string;
    class?: string;
  }

  const { id, class: className }: Props = $props();
</script>

<span data-testid="contributor-avatar" data-id={id} class={className}></span>
