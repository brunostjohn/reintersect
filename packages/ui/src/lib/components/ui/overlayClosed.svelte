<script lang="ts">
  import { onMount } from "svelte";

  interface Props {
    onClosed: () => void;
  }

  const { onClosed }: Props = $props();

  onMount(() => onClosed);
</script>
