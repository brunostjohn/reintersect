<script lang="ts">
  import type { StatusHistoryItem } from "$lib/components/circleChat/types";
  import type { PaneAgreement } from "./paneRows";
  import { m } from "@reintersect/copy/messages";
  import { Timestamp } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { StatusWhy, statusChipLabel } from "$lib/components/circleChat/primitives";
  import { agreedStatementFor, renewsAgreement } from "./paneRows";

  interface Props {
    item: StatusHistoryItem;
    agreement?: PaneAgreement | null;
    onjump: (messageId: string) => void;
  }

  const { item, agreement = null, onjump }: Props = $props();

  const renewed = $derived(renewsAgreement(item));
  const label = $derived(
    renewed
      ? m.circle_chat_pane_status_new_agreement()
      : m.circle_chat_pane_status_moved({ status: statusChipLabel(item.status) }),
  );
  const statement = $derived(renewed ? agreedStatementFor(item, agreement) : null);
</script>

<div
  class="flex min-w-0 flex-col px-4 py-1.5 text-[13px] leading-5 text-muted-foreground"
  data-circle-pane-status-change={item.status.phase}
  data-renewed={renewed ? "" : undefined}
>
  <div class="flex min-w-0 items-center gap-3">
    <span class="flex w-8 shrink-0 justify-center" aria-hidden="true">
      <PhaseGlyph phase={item.status.phase} />
    </span>

    <span class="flex min-w-0 items-center gap-1.5">
      <StatusWhy
        label={m.circle_chat_pane_status_change_why()}
        cited={item.status.why}
        status={item.status}
        {onjump}
      >
        {#snippet trigger(triggerProps)}
          <button
            {...triggerProps}
            type="button"
            class="min-w-0 truncate rounded-sm transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
          </button>
        {/snippet}
      </StatusWhy>
      <span aria-hidden="true">·</span>
      <Timestamp
        size="xs"
        time={item.status.changedAt}
        variant="timeOfDay"
        live={false}
        class="shrink-0 tabular-nums"
      />
    </span>
  </div>

  {#if statement}
    <p class="ms-11 line-clamp-2 text-foreground/80 [text-wrap:pretty]" data-agreed-statement="">
      {statement}
    </p>
  {/if}
</div>
