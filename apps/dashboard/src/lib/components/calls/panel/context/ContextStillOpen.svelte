<script lang="ts">
  import type { CallAgenda, CallAgendaItemKind } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { watch } from "runed";
  import {
    agendaSections,
    newlyCovered,
    openAgendaIds,
    TICK_BLOOM_MS,
    tickingIds,
  } from "./agendaModel";
  import ContextAgendaLists from "./ContextAgendaLists.svelte";
  import ContextSection from "./ContextSection.svelte";

  interface Props {
    agenda: CallAgenda | null;
    onopen: (kind: CallAgendaItemKind) => void;
  }

  const { agenda, onopen }: Props = $props();

  let seenOpen = $state.raw<ReadonlySet<string>>(new Set());
  let settled = $state.raw<ReadonlySet<string>>(new Set());

  const ticking = $derived(tickingIds({ agenda, seenOpen, settled }));
  const sections = $derived(agendaSections(agenda, ticking));

  const settle = (id: string) => {
    settled = new Set([...settled, id]);
  };

  watch(
    () => agenda,
    (current, previous) => {
      seenOpen = new Set([...seenOpen, ...openAgendaIds(current)]);

      for (const id of newlyCovered(previous ?? null, current)) {
        setTimeout(() => settle(id), TICK_BLOOM_MS);
      }
    },
  );
</script>

<ContextSection
  title={m.calls_panel_context_section_still_open()}
  count={agenda?.items.length ?? 0}
>
  <ContextAgendaLists {sections} {ticking} {onopen} />
</ContextSection>
