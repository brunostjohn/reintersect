<script lang="ts">
  import type { ComponentProps } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import HarnessDetailStoryHost from "./HarnessDetailStoryHost.svelte";
  import HarnessStep from "./HarnessStep.svelte";
  import { harnessTurnItems } from "./harnessCoverageFixtures";
  import { harnessChainItems } from "./harnessItems";

  interface Props {
    part: unknown;
    live?: boolean;
    detail?: ComponentProps<typeof HarnessDetailStoryHost>["detail"];
  }

  const { part, live = true, detail }: Props = $props();

  setIsPhoneContext();

  const turn = $derived(harnessTurnItems([part]));
  const rows = $derived(harnessChainItems(turn.items, { live }));
</script>

<Tooltip.Provider>
  <HarnessDetailStoryHost fullParts={turn.fullParts} {live} {detail}>
    {#each rows as row (row.key)}
      {#if row.part.type === "harness-step"}
        <HarnessStep
          part={row.part}
          partIndex={row.partIndex}
          isLast
          shimmer={false}
          disclosureKey={row.part.toolCallId}
        />
      {/if}
    {/each}
  </HarnessDetailStoryHost>
</Tooltip.Provider>
