<script lang="ts">
  import { RECAP_PEOPLE } from "@reintersect/recap-svelte/fixtures";
  import DebriefCarriedRow from "./DebriefCarriedRow.svelte";
  import { DEBRIEF_FIXTURE_COUNTERPART, debriefKeepStateRows } from "./debriefFixtures";

  const rows = debriefKeepStateRows();
</script>

<div class="min-h-dvh bg-background p-4 text-foreground sm:p-8">
  <ul class="mx-auto flex max-w-[44rem] flex-col gap-3">
    {#each rows as row (row.memoryId)}
      <DebriefCarriedRow
        {row}
        counterpart={DEBRIEF_FIXTURE_COUNTERPART}
        people={RECAP_PEOPLE}
        onkeep={() => undefined}
        onopen={() => undefined}
      />
    {/each}
  </ul>
</div>
