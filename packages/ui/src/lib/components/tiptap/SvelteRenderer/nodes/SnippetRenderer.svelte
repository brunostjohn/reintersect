<script lang="ts">
  import "../../tiptap.css";

  const { snippet, text } = $props();
</script>

{#if text}
  {text}
{:else}
  {@render snippet?.()}
{/if}
