<script lang="ts">
  import type { ConnectorImportRow } from "./connectorRows";
  import { m } from "@reintersect/copy/messages";
  import { syncShimmerPhase } from "@reintersect/ui";
  import { connectorImportLine } from "./connectorRows";

  interface Props {
    row: ConnectorImportRow;
    class: string;
  }

  const { row, class: className }: Props = $props();

  const working = $derived(row.status === "pending" || row.status === "running");
</script>

<span
  class="flex min-w-0 items-center gap-1 text-[11px] leading-tight text-muted-foreground {className}"
>
  <span
    class="min-w-0 truncate {working ? 'shimmer' : ''}"
    {@attach working ? syncShimmerPhase : undefined}
  >
    {connectorImportLine(row)}
  </span>
  {#if row.status === "skipped_unpaid"}
    <a
      class="shrink-0 underline underline-offset-2 hover:text-foreground"
      href="/settings/workspace/billing"
    >
      {m.settings_circle_history_select_see_plans()}
    </a>
  {/if}
</span>
