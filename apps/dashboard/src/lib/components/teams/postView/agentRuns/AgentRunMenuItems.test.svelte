<script lang="ts">
  import type { ReplyComposerMention } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import type { ExecuteRun, RunPhase } from "./types";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import AgentRunMenuItems from "./AgentRunMenuItems.svelte";

  interface Props {
    run: ExecuteRun;
    phase: RunPhase;
    composer?: boolean;
    fromPost?: boolean;
    onStop?: () => void;
    onDelete?: () => void;
  }

  const {
    run,
    phase,
    composer = false,
    fromPost = true,
    onStop = () => {},
    onDelete = () => {},
  }: Props = $props();

  const target = provideReplyComposerTarget();
  const mentions: ReplyComposerMention[] = [];

  if (untrack(() => composer)) {
    target.register({
      controller: { isAttached: true } as never,
      element: document.createElement("div"),
    });
    target.insertMention = (mention) => {
      mentions.push(mention);
      return true;
    };
  }

  export const insertedMentions = () => mentions;
</script>

<DropdownContextMenu.Root dropdownOpen={true}>
  <DropdownContextMenu.Area>
    <span>Run</span>
  </DropdownContextMenu.Area>
  <AgentRunMenuItems
    {run}
    {phase}
    {onStop}
    {onDelete}
    postId={fromPost ? "post-1" : undefined}
    teamId={fromPost ? "team-1" : undefined}
  />
</DropdownContextMenu.Root>
