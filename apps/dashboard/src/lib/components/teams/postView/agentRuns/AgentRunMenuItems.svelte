<script lang="ts">
  import type { ExecuteRun } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Link from "@lucide/svelte/icons/link";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Square from "@lucide/svelte/icons/square";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { createId } from "@paralleldrive/cuid2";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import { useZero } from "$lib/components/zero";
  import { useExecutePost } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    run: ExecuteRun;
    postId: string;
    teamId: string;
    turnActive: boolean;
    onStop: () => void;
    onDelete: () => void;
  }

  const { run, postId, teamId, turnActive, onStop, onDelete }: Props = $props();

  const auth = useAuthContext();
  const agentNoun = useAgentNoun();
  const z = useZero();
  const executePost = useExecutePost();

  const isOwner = $derived(run.memberId === auth.memberId);
  const isMuted = $derived(run.mutes != null);
  const runPath = $derived(resolve(`/agents/${run.id}`));
  const canRunAgain = $derived(run.modelProvider !== null && run.modelId !== null);

  const copyLink = async () => {
    try {
      await copyTextToClipboard(`${window.location.origin}${runPath}`);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  };

  const toggleMute = () => {
    if (isMuted) {
      z.mutate(mutators.ai.unmuteConversation({ conversationId: run.id }));
      return;
    }

    z.mutate(mutators.ai.muteConversation({ conversationId: run.id, muteId: createId() }));
  };

  const runAgain = () => {
    if (!(run.modelProvider && run.modelId)) return;

    void executePost({
      postId,
      teamId,
      model: {
        provider: run.modelProvider,
        modelId: run.modelId,
        reasoningEffort: run.reasoningEffort ?? undefined,
      },
      source: "run_menu",
      skippedDialog: true,
    });
  };
</script>

<DropdownContextMenu.Content>
  <DropdownContextMenu.Item closeOnSelect onSelect={() => void goto(runPath)}>
    <ArrowUpRight class="mr-2 size-4" />
    Open
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item closeOnSelect onSelect={copyLink}>
    <Link class="mr-2 size-4" />
    Copy link
  </DropdownContextMenu.Item>
  <SharePermalinkMenuItem
    label="Share run"
    getShareData={() => ({
      title: `${agentNoun.title} run`,
      url: `${window.location.origin}${runPath}`,
    })}
  />
  {#if turnActive}
    <DropdownContextMenu.Item closeOnSelect onSelect={onStop}>
      <Square class="mr-2 size-4 fill-current" />
      Stop
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item closeOnSelect disabled={!canRunAgain} onSelect={runAgain}>
    <RefreshCw class="mr-2 size-4" />
    Run again
  </DropdownContextMenu.Item>
  <DropdownContextMenu.Item closeOnSelect onSelect={toggleMute}>
    {#if isMuted}
      <Bell class="mr-2 size-4" />
      Unmute this run
    {:else}
      <BellOff class="mr-2 size-4" />
      Mute this run
    {/if}
  </DropdownContextMenu.Item>
  {#if isOwner}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash2 class="mr-2 size-4" />
      Delete run
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
