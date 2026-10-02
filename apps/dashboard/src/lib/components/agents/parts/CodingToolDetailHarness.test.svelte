<script lang="ts">
  import type { CodingToolPart } from "./codingActivity";
  import { Tooltip } from "@reintersect/ui";
  import CodingToolActivity from "./CodingToolActivity.svelte";
  import { provideItemDetailScope } from "./itemDetail";

  interface Props {
    part: CodingToolPart;
    partIndex: number;
  }

  const { part, partIndex }: Props = $props();

  provideItemDetailScope(() => ({
    conversationId: "chat-1",
    messageId: "message-1",
    livePart: () => undefined,
  }));
</script>

<Tooltip.Provider>
  <CodingToolActivity {part} {partIndex} isLast shimmer={false} />
</Tooltip.Provider>
