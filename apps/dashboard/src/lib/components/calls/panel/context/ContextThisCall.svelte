<script lang="ts">
  import type {
    CallDoIt,
    CallLiveItem,
    CallReassignTarget,
    DoItStart,
  } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import { doItFor } from "$lib/components/calls/room/liveDoIts";
  import { createRowMotion } from "$lib/dnd/rowMotion.svelte";
  import ContextItemRow from "./ContextItemRow.svelte";
  import ContextSection from "./ContextSection.svelte";
  import { openItems } from "./itemModel";

  interface Props {
    items: readonly CallLiveItem[];
    viewerMemberId?: string | null;
    reassignTargets?: readonly CallReassignTarget[];
    doIts?: readonly CallDoIt[];
    doItBlocked?: boolean;
    ondismiss?: (itemId: string) => Promise<void>;
    onreassign?: (itemId: string, identity: string) => Promise<void>;
    ondoit?: (item: CallLiveItem) => Promise<DoItStart>;
  }

  const {
    items,
    viewerMemberId = null,
    reassignTargets = [],
    doIts = [],
    doItBlocked = false,
    ondismiss,
    onreassign,
    ondoit,
  }: Props = $props();

  const open = $derived(openItems(items));
  const rowOrder = $derived(open.map(({ id }) => id).join("\n"));
  const motion = createRowMotion(() => rowOrder.split("\n"));
  const present = new Set(untrack(() => open.map(({ id }) => id)));
</script>

<ContextSection title={m.calls_panel_context_section_this_call()} count={open.length}>
  <ul class="-mx-2 flex flex-col" aria-label={m.calls_panel_context_items_label()}>
    {#each open as item (item.id)}
      <li class="min-w-0" {@attach motion.track(() => item.id)}>
        <ContextItemRow
          {item}
          arriving={!present.has(item.id)}
          {viewerMemberId}
          {reassignTargets}
          doIt={doItFor(doIts, item.id)}
          {doItBlocked}
          {ondismiss}
          {onreassign}
          {ondoit}
        />
      </li>
    {/each}
  </ul>
</ContextSection>
