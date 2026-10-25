<script lang="ts">
  import type { CallContextSource } from "$lib/components/calls/panel/context/types";
  import type { CallRoomView } from "$lib/components/calls/room/types";
  import type { CallLiveItem, CallProfile, DoItStart } from "$lib/components/calls/types";
  import type { RecorderHearingState } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import Users from "@lucide/svelte/icons/users";
  import { m } from "@reintersect/copy/messages";
  import { fade } from "svelte/transition";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import InviteToCallDialog from "$lib/components/calls/invite/InviteToCallDialog.svelte";
  import { usePostCallsState } from "$lib/components/calls/postCallsState.svelte";
  import { rewindLines } from "$lib/components/calls/room/transcriptBuffer";
  import ConnectionNotice from "$lib/components/calls/stage/ConnectionNotice.svelte";
  import { endControl } from "$lib/components/calls/stage/endControl";
  import { StageCaptions } from "$lib/components/calls/stage/live";
  import CallCaptions from "$lib/components/calls/stage/live/CallCaptions.svelte";
  import NoticeAction from "$lib/components/calls/stage/NoticeAction.svelte";
  import NoticeCard from "$lib/components/calls/stage/NoticeCard.svelte";
  import OffRecordNotice from "$lib/components/calls/stage/OffRecordNotice.svelte";
  import { OffRecordToggle } from "$lib/components/calls/stage/offRecordToggle.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import RecorderDocument from "./RecorderDocument.svelte";
  import RecorderListening from "./RecorderListening.svelte";
  import RecorderStrip from "./RecorderStrip.svelte";
  import { RecorderHearing } from "./recorderHearing.svelte";
  import { useRecorderView } from "./recorderView.svelte";

  interface Props {
    room: CallRoomView;
    callId: string;
    postId: string;
    title: string;
    profiles: ReadonlyMap<string, CallProfile>;
    viewerMemberId: string | null;
    canEnd: boolean;
    contextEnabled?: boolean;
    liveEnabled?: boolean;
    onEnd: () => unknown;
    onLeave: (reason: "button") => void;
    onRejoin: () => void;
    doItItem?: (item: CallLiveItem) => Promise<DoItStart>;
    doItBlocked?: boolean;
    onCaptionsToggled?: (on: boolean) => void;
    contextSource?: CallContextSource;
  }

  const {
    room,
    callId,
    postId,
    title,
    profiles,
    viewerMemberId,
    canEnd,
    contextEnabled = false,
    liveEnabled = false,
    onEnd,
    onLeave,
    onRejoin,
    doItItem,
    doItBlocked = false,
    onCaptionsToggled,
    contextSource,
  }: Props = $props();

  const CAPTIONS_LINGER_MS = 6000;
  const STRIP_STATUS: Record<RecorderHearingState, string> = {
    starting: m.calls_room_starting(),
    listening: m.calls_room_recording(),
    notListening: m.calls_room_not_listening(),
    paused: m.calls_room_paused(),
  };

  const postCalls = usePostCallsState();
  const circleWritable = useCircleWritable();
  const callNoun = useCallNoun();

  const view = useRecorderView({
    room: () => room,
    callId: () => callId,
    contextEnabled: () => contextEnabled,
    get contextSource() {
      return contextSource;
    },
  });
  const captions = new StageCaptions({
    room: () => room,
    enabled: () => live && liveEnabled,
    noun: callNoun,
    onToggled: (on) => onCaptionsToggled?.(on),
  });
  const offRecord = new OffRecordToggle(() => room, callNoun);
  const hearing = new RecorderHearing({ room: () => room });

  let scroller = $state<HTMLElement>();
  let ending = $state(false);
  let inviteOpen = $state(false);
  let quietKey = $state<string | null>(null);

  const live = $derived(room.phase === "connected" || room.phase === "reconnecting");
  const ended = $derived(room.phase === "ended");
  const rejoining = $derived(room.phase === "connecting" && room.joinedAtMs !== null);
  const end = $derived(
    endControl({
      participants: room.participants,
      viewer: "member",
      canEnd,
      live,
      pending: ending,
    }),
  );
  const managesRecord = $derived(canEnd && (room.listener !== null || room.offRecord !== null));
  const inviteCall = $derived(circleWritable.current ? postCalls?.liveCall : undefined);
  const selfName = $derived(room.participants.find(({ isLocal }) => isLocal)?.name ?? null);
  const listening = $derived(live && room.offRecord === null && hearing.state === "listening");
  const hearingNotice = $derived(
    view.started && room.phase === "connected" && room.offRecord === null ? hearing.state : null,
  );
  const speaking = $derived(rewindLines(room.transcript).at(-1) ?? null);
  const heard = $derived(speaking?.segments.at(-1));
  const heardKey = $derived(heard ? `${heard.id}:${heard.text}` : null);

  $effect(() => {
    const key = heardKey;

    if (key === null || !captions.shown) return;

    const timer = setTimeout(() => (quietKey = key), CAPTIONS_LINGER_MS);

    return () => clearTimeout(timer);
  });

  const runEnd = async () => {
    if (!end.offered) {
      onLeave("button");
      return;
    }

    ending = true;

    try {
      await onEnd();
    } finally {
      ending = false;
    }
  };
</script>

<div class="flex h-full min-h-0 w-full flex-col bg-background" data-room-recorder="">
  <RecorderStrip
    joinedAtMs={room.joinedAtMs}
    live={listening}
    status={STRIP_STATUS[hearing.state]}
    {ended}
    {title}
    rename={circleWritable.current ? { postId } : undefined}
    voices={view.voices}
    {profiles}
    speakingIdentity={view.speakingIdentity}
    captions={captions.offered
      ? {
          on: captions.on,
          blocked: captions.blocked !== null,
          hint: captions.hint,
          toggle: captions.toggle,
        }
      : undefined}
    record={managesRecord
      ? { off: offRecord.off, pending: offRecord.pending, toggle: () => void offRecord.toggle() }
      : undefined}
    onAskToJoin={inviteCall && !ended ? () => (inviteOpen = true) : undefined}
    end={{
      label: end.offered ? m.calls_room_end() : m.calls_stage_leave(),
      pending: ending,
      run: () => void runEnd(),
    }}
  />

  <div class="relative min-h-0 flex-1">
    <div
      class="pointer-events-none absolute inset-x-0 top-3 z-10 flex flex-col items-center gap-2 px-3 [&>*]:pointer-events-auto"
    >
      <ConnectionNotice
        phase={room.phase}
        reason={room.disconnectReason}
        {rejoining}
        {onRejoin}
        onLeave={() => onLeave("button")}
      />

      {#if room.offRecord}
        <OffRecordNotice
          offRecord={room.offRecord}
          {selfName}
          pending={offRecord.pending}
          onResume={managesRecord ? () => void offRecord.toggle() : undefined}
        />
      {/if}

      {#if view.micBlocked}
        <NoticeCard alert>
          <CircleAlert class="size-4 shrink-0 text-destructive" aria-hidden="true" />
          <span class="flex min-w-0 flex-col">
            <span class="font-medium">{m.calls_room_mic_blocked()}</span>
            <span class="text-muted-foreground">{m.calls_room_mic_blocked_hint()}</span>
          </span>
          <NoticeAction onclick={() => void room.toggleMic()}>
            {m.common_actions_try_again()}
          </NoticeAction>
        </NoticeCard>
      {:else if hearingNotice === "notListening"}
        <NoticeCard alert>
          <span class="flex min-w-0 flex-col">
            <span class="font-medium">{m.calls_room_not_listening()}</span>
            <span class="text-muted-foreground">{m.calls_room_not_listening_hint()}</span>
          </span>
          <NoticeAction onclick={onRejoin}>{m.common_actions_try_again()}</NoticeAction>
        </NoticeCard>
      {:else if hearingNotice === "paused"}
        <NoticeCard>
          <span class="flex min-w-0 flex-col pr-1.5">
            <span class="font-medium">{m.calls_room_paused()}</span>
            <span class="text-muted-foreground">{m.calls_room_paused_hint()}</span>
          </span>
        </NoticeCard>
      {:else if view.voicesUnavailable}
        <NoticeCard>
          <Users class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="flex min-w-0 flex-col pr-1.5">
            <span class="font-medium">{m.calls_room_voices_unavailable()}</span>
            <span class="text-muted-foreground">{m.calls_room_voices_unavailable_hint()}</span>
          </span>
        </NoticeCard>
      {/if}
    </div>

    <div
      bind:this={scroller}
      class="@container/recorder h-full overflow-y-auto overscroll-contain [scrollbar-gutter:stable]"
    >
      {#if view.started}
        <div in:fade={{ duration: 200 }}>
          <RecorderDocument
            sections={view.sections}
            now={ended ? null : view.now}
            nameOf={view.nameOf}
            {viewerMemberId}
            doIts={room.doIts}
            {doItBlocked}
            ondoit={doItItem}
            {scroller}
          />
        </div>
      {:else}
        <div class="grid h-full place-items-center">
          <RecorderListening
            track={view.micTrack}
            hearing={hearing.state}
            onRetry={view.micBlocked ? undefined : onRejoin}
          />
        </div>
      {/if}
    </div>
  </div>

  {#if captions.shown}
    <div
      class="flex h-24 shrink-0 items-end justify-center px-3 pb-3"
      transition:fade={{ duration: 150 }}
    >
      <CallCaptions turn={heardKey === quietKey ? null : speaking} />
    </div>
  {/if}
</div>

{#if inviteCall && postCalls}
  <InviteToCallDialog bind:open={inviteOpen} call={inviteCall} calls={postCalls} />
{/if}
