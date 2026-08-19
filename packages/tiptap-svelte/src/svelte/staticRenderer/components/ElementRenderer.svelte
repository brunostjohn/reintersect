<script lang="ts">
  interface Props {
    tag: string;
    attrs?: Record<string, any>;
    children?: import("svelte").Snippet;
  }

  const { tag, attrs = {}, children }: Props = $props();
</script>

<svelte:element this={tag} {...attrs}>{@render children?.()}</svelte:element>
