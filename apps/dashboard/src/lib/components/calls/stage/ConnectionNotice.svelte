<script lang="ts">
  import type { CallDisconnectReason, CallPhase } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import CallSpinner from "./CallSpinner.svelte";
  import NoticeAction from "./NoticeAction.svelte";
  import NoticeCard from "./NoticeCard.svelte";

  interface Props {
    phase: CallPhase;
    reason: CallDisconnectReason | null;
    rejoining?: boolean;
    onRejoin: () => void;
    onLeave: () => void;
    class?: string;
  }

  const { phase, reason, rejoining = false, onRejoin, onLeave, class: className }: Props = $props();

  const TERMINAL_MESSAGES: Partial<Record<CallDisconnectReason, string>> = {
    duplicate_identity: m.calls_stage_notice_duplicate_identity(),
    ended: m.calls_stage_notice_ended(),
    removed: m.calls_stage_notice_removed(),
  };

  const notice = $derived.by(() => {
    if (phase === "reconnecting") return { kind: "reconnecting" as const };
    if (phase === "ended") return { kind: "terminal" as const, text: m.calls_stage_notice_ended() };
    if (phase !== "disconnected" || reason === null || reason === "left") return null;

    const terminal = TERMINAL_MESSAGES[reason];

    return terminal === undefined
      ? { kind: "rejoin" as const }
      : { kind: "terminal" as const, text: terminal };
  });
</script>

{#if notice?.kind === "reconnecting" || rejoining}
  <NoticeCard class={className}>
    <CallSpinner class="text-muted-foreground" />
    <span class="pr-1.5">{m.calls_stage_notice_reconnecting()}</span>
  </NoticeCard>
{:else if notice?.kind === "rejoin"}
  <NoticeCard alert class={className}>
    <span>{m.calls_stage_notice_disconnected()}</span>
    <NoticeAction brand onclick={onRejoin}>{m.calls_stage_rejoin()}</NoticeAction>
  </NoticeCard>
{:else if notice?.kind === "terminal"}
  <NoticeCard alert class={className}>
    <span>{notice.text}</span>
    <NoticeAction onclick={onLeave}>{m.calls_stage_leave()}</NoticeAction>
  </NoticeCard>
{/if}
