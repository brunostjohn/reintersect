<script lang="ts">
    const { children } = $props();
    import "../../tiptap.css";
  </script>
  
  <div class="">
    {@render children?.()}
  </div>