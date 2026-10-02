<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AgentActivitySource } from "$lib/analytics/types";
  import { untrack } from "svelte";
  import { provideActivitySource } from "./activityNavigator";

  interface Props {
    source: AgentActivitySource;
    children: Snippet;
  }

  const { source, children }: Props = $props();

  provideActivitySource(untrack(() => source));
</script>

{@render children()}
