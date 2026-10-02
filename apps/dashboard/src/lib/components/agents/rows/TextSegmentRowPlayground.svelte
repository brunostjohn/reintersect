<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import SegmentRowStoryHost from "./SegmentRowStoryHost.svelte";
  import { storyCore, storySegmentRow, storyTurn } from "./segmentRowStoryFixtures";
  import TextSegmentRow from "./TextSegmentRow.svelte";

  type TextScene = "streaming" | "settled" | "empty" | "malformed";

  interface Props {
    scene?: TextScene;
  }

  const { scene = "settled" }: Props = $props();

  const CODE = Array.from(
    { length: 24 },
    (_, index) => `  const row${index} = rows.at(${index});`,
  ).join("\n");

  const SETTLED_TEXT = `Each assistant turn now renders as flat rows, so the list measures a chain, a paragraph and a footer on their own.

The chain keeps its collapsible, and its items load only while it is open:

\`\`\`ts
export const measureRows = (rows: readonly Row[]) => {
  ${CODE}
};
\`\`\`

Expand the block above, scroll it away, and it stays expanded when it comes back.`;

  const STREAMING_TEXT = SETTLED_TEXT.slice(0, SETTLED_TEXT.indexOf("const row12"));

  const streaming = $derived(scene === "streaming");
  const turn = $derived(
    storyTurn({ turnActive: streaming, settled: !streaming, streaming, chainsActive: streaming }),
  );

  const PARTS = {
    streaming: { type: "text", text: STREAMING_TEXT, state: "streaming" },
    settled: { type: "text", text: SETTLED_TEXT, state: "done" },
    empty: { type: "text", text: "<!-- nothing to show -->", state: "done" },
    malformed: { type: "reasoning", text: "Not a text part.", state: "done" },
  } satisfies Record<TextScene, TranscriptPart>;

  const row = $derived(
    storySegmentRow({ kind: "text", anchor: 9, live: streaming, part: PARTS[scene] }),
  );
</script>

{#key scene}
  <SegmentRowStoryHost>
    <TextSegmentRow core={storyCore} {turn} {row} />
  </SegmentRowStoryHost>
{/key}
