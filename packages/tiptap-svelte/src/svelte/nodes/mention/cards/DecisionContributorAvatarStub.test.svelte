<script lang="ts">
  interface Props {
    id: string;
    class?: string;
    loading?: boolean;
  }

  const { id, class: className, loading = false }: Props = $props();
</script>

<span data-testid="contributor-avatar" data-id={id} data-loading={loading} class={className}></span>
