<script lang="ts">
  interface Props {
    run: () => boolean;
  }

  const { run }: Props = $props();
</script>

{#if run()}
  <span></span>
{/if}
