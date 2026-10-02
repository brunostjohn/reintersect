<script lang="ts">
  import type { AgentErrorData } from "@reintersect/background-jobs/ai";
  import DataSegmentRow from "./DataSegmentRow.svelte";
  import SegmentRowStoryHost from "./SegmentRowStoryHost.svelte";
  import { storyCore, storySegmentRow, storyTurn } from "./segmentRowStoryFixtures";

  type DataScene = "error" | "retrying" | "recovered" | "update" | "complete" | "failed";

  interface Props {
    scene?: DataScene;
  }

  const { scene = "error" }: Props = $props();

  const ANCHOR = 12;

  const error = (fields: Partial<AgentErrorData> = {}): AgentErrorData => ({
    kind: "provider-overloaded",
    phase: "failed",
    provider: "AnthropicClaudeCode",
    title: "Anthropic is overloaded",
    detail: "Anthropic is turning requests away because its servers are at capacity.",
    retryable: true,
    ...fields,
  });

  const errorRow = (data: AgentErrorData, anchor = ANCHOR) =>
    storySegmentRow({ kind: "error", anchor, part: { type: "data-agentError", data } });

  const toolRow = (kind: "update" | "outcome", type: `tool-${string}`, input: unknown) =>
    storySegmentRow({
      kind,
      anchor: ANCHOR,
      part: { type, toolCallId: `story-${type}`, state: "input-available", input },
    });

  const settled = (row: ReturnType<typeof errorRow>) => ({ turn: storyTurn(), rows: [row] });

  const SCENES = {
    error: () => settled(errorRow(error())),
    retrying: () => ({
      turn: storyTurn({ turnActive: true, chainsActive: true, settled: false, streaming: true }),
      rows: [
        errorRow(error()),
        errorRow(error({ phase: "retrying", attempt: 2, maxAttempts: 4 }), ANCHOR + 1),
      ],
    }),
    recovered: () => settled(errorRow(error({ phase: "recovered" }))),
    update: () =>
      settled(
        toolRow("update", "tool-ReportProgress", {
          update:
            "The rows render on their own now. Next I am checking that a chain keeps its height while it closes.",
        }),
      ),
    complete: () =>
      settled(
        toolRow("outcome", "tool-TaskComplete", {
          summary: "Split each turn into flat rows and kept the chain animation as it was.",
        }),
      ),
    failed: () =>
      settled(
        toolRow("outcome", "tool-TaskFailed", {
          reason: "The preview never started, so the rows could not be measured in a browser.",
        }),
      ),
  } satisfies Record<DataScene, () => unknown>;

  const current = $derived(SCENES[scene]());
</script>

{#key scene}
  <SegmentRowStoryHost>
    {#each current.rows as row (row.id)}
      <DataSegmentRow core={storyCore} turn={current.turn} {row} />
    {/each}
  </SegmentRowStoryHost>
{/key}
