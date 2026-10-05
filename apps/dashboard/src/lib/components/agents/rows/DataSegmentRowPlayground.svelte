<script lang="ts">
  import type { AgentErrorData } from "@reintersect/background-jobs/ai";
  import type { ConversationCore } from "$lib/components/agents/conversation";
  import { AGENT_CAPABILITIES } from "@reintersect/effect/schema";
  import DataSegmentRow from "./DataSegmentRow.svelte";
  import SegmentRowStoryHost from "./SegmentRowStoryHost.svelte";
  import { storyCore, storySegmentRow, storyTurn } from "./segmentRowStoryFixtures";

  type DataScene =
    | "partial"
    | "empty"
    | "error"
    | "retrying"
    | "recovered"
    | "update"
    | "complete"
    | "failed"
    | "harnessError"
    | "sessionLost"
    | "sessionLostReadOnly";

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

  const lostSession = error({
    kind: "session-unrecoverable",
    title: "Couldn't restore Claude Code's session",
    detail:
      "Claude Code's workspace was replaced and its earlier session couldn't be restored. A fresh session keeps this conversation, but Claude Code starts without its earlier working memory.",
    retryable: false,
  });

  const claudeCodeCore = (canWrite: boolean) =>
    ({
      ...storyCore,
      capabilities: AGENT_CAPABILITIES.claudeCode,
      canWrite,
    }) as unknown as ConversationCore;

  const errorRow = (data: AgentErrorData, anchor = ANCHOR) =>
    storySegmentRow({ kind: "error", anchor, part: { type: "data-agentError", data } });

  const toolRow = (kind: "update" | "outcome", type: `tool-${string}`, input: unknown) =>
    storySegmentRow({
      kind,
      anchor: ANCHOR,
      part: { type, toolCallId: `story-${type}`, state: "input-available", input },
    });

  const settled = (row: ReturnType<typeof errorRow>, core: ConversationCore = storyCore) => ({
    core,
    turn: storyTurn(),
    rows: [row],
  });

  const SCENES = {
    partial: () =>
      settled(
        storySegmentRow({
          kind: "error",
          anchor: ANCHOR,
          part: { type: "data-agentError", data: { phase: "failed", title: "The run failed" } },
        }),
      ),
    empty: () =>
      settled(
        storySegmentRow({
          kind: "error",
          anchor: ANCHOR,
          part: { type: "data-agentError", data: {} },
        }),
      ),
    error: () => settled(errorRow(error())),
    retrying: () => ({
      core: storyCore,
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
    harnessError: () =>
      settled(
        errorRow(
          error({
            kind: "provider-declined",
            title: "Claude declined to continue",
            detail: "Claude stopped partway through this reply.",
            retryable: false,
          }),
        ),
        claudeCodeCore(true),
      ),
    sessionLost: () => settled(errorRow(lostSession), claudeCodeCore(true)),
    sessionLostReadOnly: () => settled(errorRow(lostSession), claudeCodeCore(false)),
  } satisfies Record<DataScene, () => unknown>;

  const current = $derived(SCENES[scene]());
</script>

{#key scene}
  <SegmentRowStoryHost>
    {#each current.rows as row (row.id)}
      <DataSegmentRow core={current.core} turn={current.turn} {row} />
    {/each}
  </SegmentRowStoryHost>
{/key}
