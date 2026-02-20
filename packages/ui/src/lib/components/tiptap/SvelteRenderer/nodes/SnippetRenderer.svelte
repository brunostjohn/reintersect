<script lang="ts">
    const { snippet, text } = $props();
    import "../../tiptap.css";
  </script>
  
  {#if text}
    {text}
  {:else}
    {@render snippet?.()}
  {/if}