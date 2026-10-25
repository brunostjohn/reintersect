<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallRoomView } from "$lib/components/calls/room/types";
  import type {
    CallEcho,
    CallEchoKind,
    CallLiveItemKind,
    DoItStart,
  } from "$lib/components/calls/types";
  import type { OnTheRecord } from "./onTheRecord.svelte";
  import { cn } from "@reintersect/ui/utils";
  import { watch } from "runed";
  import { rewindLines } from "$lib/components/calls/room/transcriptBuffer";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import CallCaptions from "./CallCaptions.svelte";
  import CallEchoLine from "./CallEchoLine.svelte";
  import CatchUpNotice from "./CatchUpNotice.svelte";
  import { EchoPresenter } from "./echoPresenter.svelte";
  import { LIVE_DOCK } from "./liveCard";
  import OnTheRecordCard from "./OnTheRecordCard.svelte";
  import RewindSheet from "./RewindSheet.svelte";

  interface Props {
    room: CallRoomView;
    enabled: boolean;
    rewindOpen: boolean;
    notices: Snippet;
    onEchoOpened: (kind: CallEchoKind) => void;
    onNudgeRequested?: () => void;
    onCatchUpShown?: (lineCount: number) => void;
    onCatchUpOpened?: (kind: CallLiveItemKind) => void;
    ondoit?: (echo: CallEcho) => Promise<DoItStart>;
    doItBlocked?: boolean;
    record?: OnTheRecord;
    pager?: boolean;
    captions?: boolean;
  }

  const {
    room,
    enabled,
    rewindOpen,
    notices,
    onEchoOpened,
    onNudgeRequested,
    onCatchUpShown,
    onCatchUpOpened,
    ondoit,
    doItBlocked = false,
    record,
    pager = false,
    captions = false,
  }: Props = $props();

  const circleWritable = useCircleWritable();

  const presenter = new EchoPresenter({
    echoes: () => (enabled ? room.echoes : []),
    seeded: () => room.seededEchoIds,
  });

  const CAPTIONS_LINGER_MS = 6000;

  const rewind = $derived(rewindLines(room.transcript));
  const catchUp = $derived(enabled ? room.returnedCatchUp : null);

  let quietKey = $state<string | null>(null);

  const speaking = $derived(rewind.at(-1) ?? null);
  const heard = $derived(speaking?.segments.at(-1));
  const heardKey = $derived(heard ? `${heard.id}:${heard.text}` : null);

  $effect(() => {
    const key = heardKey;

    if (key === null || !captions) return;

    const timer = setTimeout(() => (quietKey = key), CAPTIONS_LINGER_MS);

    return () => clearTimeout(timer);
  });

  watch(
    () => catchUp,
    (shown, before) => {
      if (shown !== null && before == null) onCatchUpShown?.(shown.lines.length);
    },
  );
</script>

<div
  class="pointer-events-none absolute inset-x-0 top-2 z-10 flex flex-col items-center gap-2 px-2 [&>*]:pointer-events-auto"
>
  {@render notices()}

  {#if catchUp}
    <CatchUpNotice
      {catchUp}
      onDismiss={() => room.dismissCatchUp()}
      onOpen={(line) => onCatchUpOpened?.(line.kind)}
    />
  {/if}
</div>

<div class={cn(LIVE_DOCK, pager && "pb-12", !pager && captions && "pb-10")}>
  {#if enabled}
    <CallEchoLine
      echo={presenter.current}
      onopen={onEchoOpened}
      onhold={presenter.hold}
      onrelease={presenter.release}
      onnudge={circleWritable.current ? room.nudge : undefined}
      onnudgerequested={onNudgeRequested}
      doIts={room.doIts}
      {ondoit}
      {doItBlocked}
    />
  {/if}

  {#if record?.open}
    <OnTheRecordCard {record} />
  {/if}

  <RewindSheet lines={rewind} open={rewindOpen && !record?.open} />

  {#if captions && !rewindOpen && !record?.open}
    <CallCaptions turn={heardKey === quietKey ? null : speaking} />
  {/if}
</div>
