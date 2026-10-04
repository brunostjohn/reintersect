<script lang="ts">
  import type { ConversationListCore } from "$lib/components/agents/conversation";

  interface Props {
    core: ConversationListCore;
    scroller: HTMLElement | null;
    endInset: number;
    permalinks?: boolean;
    messageActions?: boolean;
  }

  const { core, permalinks = true, messageActions = true }: Props = $props();
</script>

<div
  data-subagent-list
  data-conversation-id={core.conversationId}
  data-turn-phase={core.turnPhase}
  data-can-write={String(core.canWrite)}
  data-reactions={String(core.reactionsEnabled)}
  data-feedback={String(core.feedbackApi !== undefined)}
  data-edit={String(core.capabilities.edit)}
  data-regenerate={String(core.capabilities.regenerate)}
  data-permalinks={String(permalinks)}
  data-message-actions={String(messageActions)}
></div>
