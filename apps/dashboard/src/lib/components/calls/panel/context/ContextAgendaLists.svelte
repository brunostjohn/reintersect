<script lang="ts">
  import type { CallAgendaItemKind } from "$lib/components/calls/types";
  import type { AgendaSections } from "./agendaModel";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
  import { AGENDA_COVERED_HEADING_KEY, agendaRowOrder } from "./agendaModel";
  import ContextAgendaRow from "./ContextAgendaRow.svelte";
  import { CONTEXT_HEADING, CONTEXT_REVEAL } from "./contextStyles";

  interface Props {
    sections: AgendaSections;
    ticking: ReadonlySet<string>;
    onopen: (kind: CallAgendaItemKind) => void;
  }

  const { sections, ticking, onopen }: Props = $props();

  const rowOrder = $derived(agendaRowOrder(sections).join("\n"));
  const motion = createRowMotion(() => rowOrder.split("\n"));
</script>

<div class="flex flex-col">
  <div class={cn(CONTEXT_REVEAL, sections.cleared ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
    <div class="min-h-0 overflow-hidden">
      {#if sections.cleared}
        <p class="py-1.5 text-[13px] leading-snug text-foreground" role="status">
          {m.calls_panel_context_all_covered()}
        </p>
      {/if}
    </div>
  </div>

  {#if sections.open.length > 0}
    <ul class="-mx-2 flex flex-col" aria-label={m.calls_panel_context_still_open_label()}>
      {#each sections.open as item (item.id)}
        <li class="min-w-0" {@attach motion.track(() => item.id)}>
          <ContextAgendaRow
            {item}
            ticking={ticking.has(item.id)}
            onopen={() => onopen(item.kind)}
          />
        </li>
      {/each}
    </ul>
  {/if}

  <div
    class={cn(CONTEXT_REVEAL, sections.hasCovered ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
    {@attach motion.track(() => AGENDA_COVERED_HEADING_KEY)}
  >
    <div class="min-h-0 overflow-hidden">
      {#if sections.hasCovered}
        <h4 class={cn(CONTEXT_HEADING, "pb-2.5 pt-4")}>
          {m.calls_panel_context_section_covered()}
        </h4>
      {/if}
    </div>
  </div>

  {#if sections.covered.length > 0}
    <ul class="-mx-2 flex flex-col" aria-label={m.calls_panel_context_covered_label()}>
      {#each sections.covered as item (item.id)}
        <li class="relative min-w-0 bg-background" {@attach motion.track(() => item.id)}>
          <ContextAgendaRow {item} onopen={() => onopen(item.kind)} />
        </li>
      {/each}
    </ul>
  {/if}
</div>
