<script lang="ts">
  import type { AgentBlockBodyProps } from "./adapter.ts";

  const { id, live }: AgentBlockBodyProps = $props();
</script>

<div class="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
  <span class="min-w-0 truncate font-medium text-foreground">Stub body for {id}</span>
  <span class="shrink-0 text-muted-foreground">{live ? "Live" : "Static"}</span>
</div>
