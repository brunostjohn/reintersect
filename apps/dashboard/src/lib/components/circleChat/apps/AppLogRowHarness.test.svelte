<script lang="ts">
  import type { AppLogEvent, AppLogNeighbour } from "./types";
  import { DropdownContextMenu, Tooltip } from "@reintersect/ui";
  import AppLogRow from "./AppLogRow.svelte";

  interface HarnessRow {
    readonly event: AppLogEvent;
    readonly previous: AppLogNeighbour;
  }

  interface Props {
    rows: ReadonlyArray<HarnessRow>;
    now: number;
  }

  const { rows, now }: Props = $props();
</script>

<Tooltip.Provider>
  <DropdownContextMenu.Root>
    {#each rows as { event, previous } (event.key)}
      <AppLogRow {event} {previous} {now} />
    {/each}
  </DropdownContextMenu.Root>
</Tooltip.Provider>
