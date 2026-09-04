<script lang="ts">
  import type { ExecuteRun, RunPhase } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Link from "@lucide/svelte/icons/link";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Share2 from "@lucide/svelte/icons/share-2";
  import Square from "@lucide/svelte/icons/square";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { createId } from "@paralleldrive/cuid2";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { useModelProviderGate } from "$lib/components/agents/hooks";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useExecutePost } from "$lib/hooks";
  import { useAgentNoun } from "$lib/preferences";
  import { canWriteRun, isTerminalRunPhase } from "./agentRunPermissions";

  interface Props {
    run: ExecuteRun;
    postId: string;
    teamId: string;
    phase: RunPhase;
    onStop: () => void;
    onDelete: () => void;
  }

  const { run, postId, teamId, phase, onStop, onDelete }: Props = $props();

  const auth = useAuthContext();
  const agentNoun = useAgentNoun();
  const z = useZero();
  const executePost = useExecutePost();
  const providerGate = useModelProviderGate(() => ({ requiredProvider: run.modelProvider }));
  const conversation = useZeroQuery(() => queries.ai.conversation({ id: run.id }));
  const myCircles = useZeroQuery(() => queries.circles.myCircles());

  const isOwner = $derived(run.memberId === auth.memberId);
  const isMuted = $derived(run.mutes != null);
  const runPath = $derived(resolve(`/agents/${run.id}`));
  const terminal = $derived(isTerminalRunPhase(phase));

  const viewerTeamIds = $derived(
    new Set((myCircles.current ?? []).map(({ teamId: circleTeamId }) => circleTeamId)),
  );

  const canStop = $derived(
    !terminal &&
      canWriteRun({
        ownerMemberId: run.memberId,
        viewerMemberId: auth.memberId,
        memberGrants: conversation.current?.sharedWithMembers ?? [],
        circleGrants: conversation.current?.sharedWithCircles ?? [],
        viewerTeamIds,
      }),
  );

  const runAgainModel = $derived(
    run.modelProvider && run.modelId
      ? {
          provider: run.modelProvider,
          modelId: run.modelId,
          reasoningEffort: run.reasoningEffort ?? undefined,
        }
      : undefined,
  );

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
    if (runAgainModel === undefined) return;

    void executePost({
      postId,
      teamId,
      model: runAgainModel,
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

  <DropdownContextMenu.Sub>
    <DropdownContextMenu.SubTrigger>
      <Share2 class="mr-2 size-4" />
      Share…
    </DropdownContextMenu.SubTrigger>
    <DropdownContextMenu.SubContent>
      <DropdownContextMenu.Item closeOnSelect onSelect={copyLink}>
        <Link class="mr-2 size-4" />
        Copy link
      </DropdownContextMenu.Item>
      <SharePermalinkMenuItem
        label="Share via…"
        getShareData={() => ({
          title: `${agentNoun.title} run`,
          url: `${window.location.origin}${runPath}`,
        })}
      />
    </DropdownContextMenu.SubContent>
  </DropdownContextMenu.Sub>

  {#if canStop}
    <DropdownContextMenu.Item closeOnSelect onSelect={onStop}>
      <Square class="mr-2 size-4 fill-current" />
      Stop
    </DropdownContextMenu.Item>
  {/if}

  {#if terminal && !providerGate.blocked}
    <DropdownContextMenu.Item
      closeOnSelect
      disabled={runAgainModel === undefined}
      onSelect={runAgain}
    >
      <RefreshCw class="mr-2 size-4" />
      Run again
    </DropdownContextMenu.Item>
  {/if}

  <DropdownContextMenu.Item closeOnSelect onSelect={toggleMute}>
    {#if isMuted}
      <Bell class="mr-2 size-4" />
      Unmute notifications
    {:else}
      <BellOff class="mr-2 size-4" />
      Mute notifications
    {/if}
  </DropdownContextMenu.Item>

  {#if isOwner && terminal}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash2 class="mr-2 size-4" />
      Delete run
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
