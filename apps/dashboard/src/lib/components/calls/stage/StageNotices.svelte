<script lang="ts">
  import type { CallRoomView } from "$lib/components/calls/room/types";
  import type { OffRecordToggle } from "./offRecordToggle.svelte";
  import AudioUnblockNotice from "./AudioUnblockNotice.svelte";
  import CapWarningNotice from "./CapWarningNotice.svelte";
  import ConnectionNotice from "./ConnectionNotice.svelte";
  import OffRecordNotice from "./OffRecordNotice.svelte";

  interface Props {
    room: CallRoomView;
    live: boolean;
    offRecord: OffRecordToggle;
    managesRecord: boolean;
    onRejoin: () => void;
    onLeave: () => void;
  }

  const { room, live, offRecord, managesRecord, onRejoin, onLeave }: Props = $props();

  const rejoining = $derived(room.phase === "connecting" && room.joinedAtMs !== null);
  const selfName = $derived(room.participants.find(({ isLocal }) => isLocal)?.name ?? null);
</script>

{#if live && room.offRecord}
  <OffRecordNotice
    offRecord={room.offRecord}
    {selfName}
    pending={offRecord.pending}
    onResume={managesRecord ? () => void offRecord.toggle() : undefined}
  />
{/if}

<ConnectionNotice
  phase={room.phase}
  reason={room.disconnectReason}
  {rejoining}
  {onRejoin}
  {onLeave}
/>

{#if live && !room.canPlaybackAudio}
  <AudioUnblockNotice onStartAudio={() => void room.startAudio()} />
{/if}

{#if live && room.systemNotice}
  <CapWarningNotice
    minutes={room.systemNotice.minutes}
    onDismiss={() => room.dismissSystemNotice()}
  />
{/if}
