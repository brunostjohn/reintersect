<script lang="ts">
  import "../../tiptap.css";

  const { children } = $props();
</script>

<div class="">{@render children?.()}</div>
