<script lang="ts">
  import type { ExecuteRun, RunPhase } from "./types";
  import { DropdownContextMenu } from "@reintersect/ui";
  import AgentRunMenuItems from "./AgentRunMenuItems.svelte";

  interface Props {
    run: ExecuteRun;
    phase: RunPhase;
    onStop?: () => void;
    onDelete?: () => void;
  }

  const { run, phase, onStop = () => {}, onDelete = () => {} }: Props = $props();
</script>

<DropdownContextMenu.Root dropdownOpen={true}>
  <DropdownContextMenu.Area>
    <span>Run</span>
  </DropdownContextMenu.Area>
  <AgentRunMenuItems {run} {phase} {onStop} {onDelete} postId="post-1" teamId="team-1" />
</DropdownContextMenu.Root>
