<script lang="ts">
  import type { AgentSegmentEventRow } from "$lib/components/agents/model";
  import type { TurnView } from "$lib/components/agents/turns";

  interface Props {
    turn: TurnView;
    row: AgentSegmentEventRow;
    compact?: boolean;
    continuesBelow?: boolean;
    revealed?: boolean;
  }

  const { turn, row, compact = false, continuesBelow = false, revealed = false }: Props = $props();
</script>

<p
  data-testid={row.assistantSegment.id}
  data-kind={row.assistantSegment.kind}
  data-compact={compact}
  data-continues-below={continuesBelow}
  data-revealed={revealed}
>
  {turn.messageId}
</p>
