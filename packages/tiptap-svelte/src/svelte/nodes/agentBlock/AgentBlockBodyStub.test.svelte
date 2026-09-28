<script lang="ts">
  import type { AgentBlockBodyProps } from "./adapter.ts";

  const { id, live }: AgentBlockBodyProps = $props();
</script>

<div data-testid="agent-block-body" data-body-id={id} data-live={String(live)}></div>
