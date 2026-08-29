<script lang="ts">
  import type { ExecuteRun } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import AgentRunCard from "./AgentRunCard.svelte";

  interface Props {
    run: ExecuteRun;
    onDelete?: (conversationId: string) => void;
  }

  const { run, onDelete = () => undefined }: Props = $props();
</script>

<Tooltip.Provider>
  <AgentRunCard {run} postId="post-1" teamId="team-1" {onDelete} />
</Tooltip.Provider>
