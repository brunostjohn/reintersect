<script lang="ts">
  interface Props {
    class?: string;
    [key: string]: unknown;
  }

  const { class: className = "" }: Props = $props();
</script>

<canvas data-testid="blurhash-canvas" class={className}></canvas>
