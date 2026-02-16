<script lang="ts">
    import { Render } from "@humanspeak/svelte-render";
    import "../../tiptap.css";
    const { component } = $props();
  </script>
  
  <Render of={component} />