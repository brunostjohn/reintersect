<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import { mainAgentMessagePart } from "@reintersect/database/agentTranscript";
  import SegmentRowStoryHost from "$lib/components/agents/rows/SegmentRowStoryHost.svelte";
  import {
    storyCore,
    storySegmentRow,
    storyTurn,
  } from "$lib/components/agents/rows/segmentRowStoryFixtures";
  import TextSegmentRow from "$lib/components/agents/rows/TextSegmentRow.svelte";

  type MainAgentScene = "brief" | "followUp" | "long" | "empty" | "unmarked";

  interface Props {
    scene?: MainAgentScene;
  }

  const { scene = "brief" }: Props = $props();

  const BRIEF = "Audit the billing webhook retries. List every place a delivery is retried.";

  const FOLLOW_UP = "Also check what happens when the retry cap is hit. Does it dead-letter?";

  const REPLY = "There are three retry paths. The checkout webhook retries five times, then drops.";

  const LONG_BRIEF = Array.from(
    { length: 6 },
    (_, index) => `${index + 1}. Read \`handler${index}.ts\` and note how it retries and gives up.`,
  ).join("\n");

  const own = (text: string): TranscriptPart => ({ type: "text", text, state: "done" });

  const SCENES: Readonly<Record<MainAgentScene, ReadonlyArray<TranscriptPart>>> = {
    brief: [mainAgentMessagePart(BRIEF), own(REPLY)],
    followUp: [own(REPLY), mainAgentMessagePart(FOLLOW_UP), own(REPLY)],
    long: [mainAgentMessagePart(`${BRIEF}\n\n${LONG_BRIEF}`)],
    empty: [mainAgentMessagePart("   "), own(REPLY)],
    unmarked: [own(BRIEF), own(REPLY)],
  };

  const turn = storyTurn();
  const rows = $derived(
    SCENES[scene].map((part, index) => storySegmentRow({ kind: "text", anchor: index * 2, part })),
  );
</script>

{#key scene}
  <SegmentRowStoryHost>
    {#each rows as row (row.id)}
      <TextSegmentRow core={storyCore} {turn} {row} />
    {/each}
  </SegmentRowStoryHost>
{/key}
