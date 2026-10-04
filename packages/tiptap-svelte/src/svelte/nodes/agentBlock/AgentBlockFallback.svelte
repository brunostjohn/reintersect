<script lang="ts">
  import type { AgentBlockKind } from "@reintersect/tiptap/isomorphic";
  import { m } from "@reintersect/copy/messages";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";

  interface Props {
    kind: AgentBlockKind;
  }

  const { kind }: Props = $props();

  const FALLBACK_MESSAGES = {
    run: m.editor_agent_block_run_fallback,
    decision: m.editor_agent_block_decision_fallback,
    chat: m.editor_agent_block_chat_fallback,
  } satisfies Record<AgentBlockKind, () => string>;
</script>

<div class="flex items-center gap-2 px-4 py-3 text-[13px] text-muted-foreground">
  <ReintersectMark class="size-3.5 shrink-0" />
  <span class="min-w-0 truncate">{FALLBACK_MESSAGES[kind]()}</span>
</div>
