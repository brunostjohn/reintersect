<script lang="ts">
  interface Props {
    id: string;
    class?: string;
  }

  const { id, class: className }: Props = $props();
</script>

<div data-testid="blobatar" data-blobatar-seed={id} class={className}></div>
