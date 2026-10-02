<script lang="ts">
  import type { TranscriptPart } from "@reintersect/database/agentTranscript";
  import type { CodingToolPart } from "./codingActivity";
  import CommandActivity from "./CommandActivity.svelte";
  import { provideItemDetailScope } from "./itemDetail";

  interface Props {
    part: CodingToolPart;
    detail: TranscriptPart;
    conversationId: string;
  }

  const { part, detail, conversationId }: Props = $props();

  provideItemDetailScope(() => ({
    conversationId,
    messageId: "message-1",
    livePart: () => detail,
  }));
</script>

<CommandActivity {part} partIndex={0} isLast shimmer={false} {conversationId} />
