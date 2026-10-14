<script lang="ts">
  import type { RiverDigest } from "./labScenarioFixtures";
  import type { LabStack } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { flip } from "svelte/animate";
  import { prefersReducedMotion } from "svelte/motion";
  import AgentRunsLine from "./AgentRunsLine.svelte";
  import LabSection from "./LabSection.svelte";
  import { receiveStack, sendStack } from "./labMotion";
  import RiverDigestLine from "./RiverDigestLine.svelte";
  import StackCard from "./StackCard.svelte";

  interface RunTally {
    readonly runs: number;
    readonly changes: number;
  }

  interface Props {
    worthKnowing: ReadonlyArray<LabStack>;
    yesterday: ReadonlyArray<RiverDigest>;
    week: ReadonlyArray<RiverDigest>;
    yesterdayRuns?: RunTally;
    weekRuns?: RunTally;
    nouns: string;
  }

  const { worthKnowing, yesterday, week, yesterdayRuns, weekRuns, nouns }: Props = $props();

  const aged = $derived(
    [
      {
        id: "yesterday",
        title: m.notifications_lab_river_yesterday(),
        digests: yesterday,
        runs: yesterdayRuns,
      },
      { id: "week", title: m.notifications_lab_river_week(), digests: week, runs: weekRuns },
    ].filter((group) => group.digests.length > 0 || group.runs !== undefined),
  );
  const flipDuration = $derived(prefersReducedMotion.current ? 0 : 240);
</script>

{#if worthKnowing.length > 0}
  <LabSection title={m.notifications_lab_section_worth_knowing()} count={worthKnowing.length}>
    <div
      class="flex flex-col divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70"
    >
      {#each worthKnowing as stack (stack.id)}
        <div
          animate:flip={{ duration: flipDuration }}
          in:receiveStack={{ key: stack.id }}
          out:sendStack={{ key: stack.id }}
        >
          <StackCard {stack} compact />
        </div>
      {/each}
    </div>
  </LabSection>
{/if}

{#each aged as group (group.id)}
  <LabSection title={group.title}>
    <div class="flex flex-col">
      {#if group.runs}
        <AgentRunsLine {nouns} runs={group.runs.runs} changes={group.runs.changes} />
      {/if}
      {#each group.digests as digest (digest.id)}
        <RiverDigestLine {digest} />
      {/each}
    </div>
  </LabSection>
{/each}
