<script lang="ts">
  import type { Track } from "livekit-client";
  import MonitorUp from "@lucide/svelte/icons/monitor-up";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { attachTrack } from "$lib/components/calls/room/trackAttach";

  interface Props {
    track: Track;
    presenterName: string;
    isLocal: boolean;
    class?: string;
  }

  const { track, presenterName, isLocal, class: className }: Props = $props();

  const FIRST_FRAME_RATIO = 16 / 9;

  let videoWidth = $state(0);
  let videoHeight = $state(0);

  const label = $derived(
    isLocal
      ? m.calls_stage_presenting_self()
      : m.calls_stage_presenting_other({ name: presenterName }),
  );
  const ratio = $derived(
    videoWidth > 0 && videoHeight > 0 ? videoWidth / videoHeight : FIRST_FRAME_RATIO,
  );
</script>

<div
  class={cn(
    "relative shrink-0 overflow-hidden rounded-xl bg-black after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-border/70",
    className,
  )}
  style:aspect-ratio={ratio}
  style:width="min(100cqw, {ratio * 100}cqh)"
  data-call-screen-share
>
  <video
    class="absolute inset-0 size-full object-contain"
    autoplay
    playsinline
    muted
    bind:videoWidth
    bind:videoHeight
    {@attach attachTrack(track)}
  ></video>

  <div
    class="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-full bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground backdrop-blur-md"
  >
    <MonitorUp class="size-3 shrink-0" />
    <span class="truncate">{label}</span>
  </div>
</div>
