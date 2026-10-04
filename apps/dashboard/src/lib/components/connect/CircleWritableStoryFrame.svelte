<script lang="ts">
  import type { Snippet } from "svelte";
  import { provideCircleWritable } from "./circleWritable.svelte";

  interface Props {
    writable: boolean;
    children: Snippet;
  }

  const { writable, children }: Props = $props();

  provideCircleWritable(() => writable);
</script>

{@render children()}
