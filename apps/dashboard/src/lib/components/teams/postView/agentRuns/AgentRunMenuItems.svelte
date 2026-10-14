<script lang="ts">
  import type { ExecuteRun, RunPhase } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import Bell from "@lucide/svelte/icons/bell";
  import BellOff from "@lucide/svelte/icons/bell-off";
  import Link from "@lucide/svelte/icons/link";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Reply from "@lucide/svelte/icons/reply";
  import Square from "@lucide/svelte/icons/square";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { conversationTypeAllowsProvider } from "@reintersect/effect/schema";
  import { copyTextToClipboard, DropdownContextMenu } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { useModelProviderGate } from "$lib/components/agents/hooks";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { useReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import SharePermalinkMenuItem from "$lib/components/teams/SharePermalinkMenuItem.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useExecutePost } from "$lib/hooks";
  import { useAgentHarnessesFlag } from "$lib/hooks/useAgentHarnessesFlag.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import { canWriteRun, isTerminalRunPhase } from "./agentRunPermissions";

  interface Props {
    run: ExecuteRun;
    postId?: string;
    teamId?: string;
    phase: RunPhase;
    onStop: () => void;
    onDelete: () => void;
  }

  const { run, postId, teamId, phase, onStop, onDelete }: Props = $props();

  const auth = useAuthContext();
  const agentNoun = useAgentNoun();
  const z = useZero();
  const executePost = useExecutePost();
  const replyComposer = useReplyComposerTarget();
  const circleWritable = useCircleWritable();
  const providerGate = useModelProviderGate(() => ({
    requiredProvider: run.modelProvider,
    lockedAgent: run.conversationType,
  }));
  const agentHarnessesFlag = useAgentHarnessesFlag();
  const conversation = useZeroQuery(() => queries.ai.conversation({ id: run.id }));
  const myCircles = useZeroQuery(() => queries.circles.myCircles());

  const agent = $derived(run.conversationType);
  const agentAvailable = $derived(agent === "reintersect" || agentHarnessesFlag.flagValue);
  const isOwner = $derived(run.memberId === auth.memberId);
  const isMuted = $derived(run.mutes != null);
  const runPath = $derived(resolve(`/agents/${run.id}`));
  const terminal = $derived(isTerminalRunPhase(phase));
  const canInsertIntoReply = $derived(replyComposer?.available === true);
  const fromPost = $derived(postId !== undefined && teamId !== undefined);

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
    run.modelProvider && run.modelId && conversationTypeAllowsProvider(agent, run.modelProvider)
      ? {
          provider: run.modelProvider,
          modelId: run.modelId,
          reasoningEffort: run.reasoningEffort ?? undefined,
        }
      : undefined,
  );

  const insertIntoReply = () => {
    const inserted = replyComposer?.insertMention({
      itemType: "agentConversation",
      id: run.id,
      text: run.title ?? m.circles_run_default_title({ nounTitle: agentNoun.title }),
      contextLabel: null,
    });
    if (inserted !== true) return;

    analytics.capture("post_link_inserted", { kind: "agent_conversation", source: "agent_runs" });
  };

  const copyLink = async () => {
    try {
      await copyTextToClipboard(`${window.location.origin}${runPath}`);
      toast.success(m.common_status_link_copied());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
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
    if (runAgainModel === undefined || postId === undefined || teamId === undefined) return;

    void executePost({
      postId,
      teamId,
      agent,
      model: runAgainModel,
      source: "run_menu",
      skippedDialog: true,
    });
  };
</script>

<DropdownContextMenu.Content mobileAccessibleLabel={m.circles_run_actions_label()}>
  <DropdownContextMenu.Item closeOnSelect onSelect={() => void goto(runPath)}>
    <ArrowUpRight class="mr-2 size-4" />
    {m.common_actions_open()}
  </DropdownContextMenu.Item>

  {#if canStop}
    <DropdownContextMenu.Item closeOnSelect onSelect={onStop}>
      <Square class="mr-2 size-4 fill-current" />
      {m.common_actions_stop()}
    </DropdownContextMenu.Item>
  {/if}

  {#if terminal && fromPost && agentAvailable && circleWritable.current && !providerGate.blocked}
    <DropdownContextMenu.Item
      closeOnSelect
      disabled={runAgainModel === undefined}
      onSelect={runAgain}
    >
      <RefreshCw class="mr-2 size-4" />
      {m.circles_run_again()}
    </DropdownContextMenu.Item>
  {/if}

  <DropdownContextMenu.Separator />
  {#if canInsertIntoReply}
    <DropdownContextMenu.Item closeOnSelect onSelect={insertIntoReply}>
      <Reply class="mr-2 size-4" />
      {m.circles_insert_into_reply()}
    </DropdownContextMenu.Item>
  {/if}
  <DropdownContextMenu.Item closeOnSelect onSelect={copyLink}>
    <Link class="mr-2 size-4" />
    {m.common_actions_copy_link()}
  </DropdownContextMenu.Item>
  <SharePermalinkMenuItem
    label={m.circles_run_share()}
    getShareData={() => ({
      title: m.circles_run_default_title({ nounTitle: agentNoun.title }),
      url: `${window.location.origin}${runPath}`,
    })}
  />

  <DropdownContextMenu.Separator />
  <DropdownContextMenu.Item closeOnSelect onSelect={toggleMute}>
    {#if isMuted}
      <Bell class="mr-2 size-4" />
      {m.common_actions_unmute_notifications()}
    {:else}
      <BellOff class="mr-2 size-4" />
      {m.common_actions_mute_notifications()}
    {/if}
  </DropdownContextMenu.Item>

  {#if isOwner && terminal}
    <DropdownContextMenu.Separator />
    <DropdownContextMenu.Item closeOnSelect destructive onSelect={onDelete}>
      <Trash2 class="mr-2 size-4" />
      {m.circles_run_delete()}
    </DropdownContextMenu.Item>
  {/if}
</DropdownContextMenu.Content>
