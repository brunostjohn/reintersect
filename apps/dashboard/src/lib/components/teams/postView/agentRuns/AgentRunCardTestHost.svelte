<script lang="ts">
  import type { ExecuteRun } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { setContext } from "svelte";
  import AgentRunCard from "./AgentRunCard.svelte";

  interface Props {
    run: ExecuteRun;
    onDelete?: (conversationId: string) => void;
    surface?: "post" | "reply";
    live?: boolean;
  }

  const { run, onDelete = () => undefined, surface, live }: Props = $props();

  setContext(ZERO_CONTEXT_KEY, {
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
  });
</script>

<Tooltip.Provider>
  <AgentRunCard {run} postId="post-1" teamId="team-1" {onDelete} {surface} {live} />
</Tooltip.Provider>
