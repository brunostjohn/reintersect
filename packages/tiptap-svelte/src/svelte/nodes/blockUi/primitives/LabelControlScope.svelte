<script lang="ts">
  import type { Snippet } from "svelte";
  import { provideLabelControl } from "./labelControl.ts";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  provideLabelControl({ unclamped: true });
</script>

{@render children()}
