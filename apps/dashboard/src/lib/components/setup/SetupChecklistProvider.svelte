<script lang="ts">
  import type { Snippet } from "svelte";
  import { provideSetupChecklist } from "./useSetupChecklist.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  provideSetupChecklist();
</script>

{@render children()}
