<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";

  const props: HTMLInputAttributes = $props();
</script>

<input {...props}>
