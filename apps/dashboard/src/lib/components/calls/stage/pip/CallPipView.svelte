<script lang="ts">
  import type { CallNoun } from "$lib/components/calls/callNoun.svelte";
  import type { CallRoomView } from "$lib/components/calls/room/types";
  import Mic from "@lucide/svelte/icons/mic";
  import MicOff from "@lucide/svelte/icons/mic-off";
  import MonitorUp from "@lucide/svelte/icons/monitor-up";
  import PhoneOff from "@lucide/svelte/icons/phone-off";
  import Video from "@lucide/svelte/icons/video";
  import VideoOff from "@lucide/svelte/icons/video-off";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { attachTrack } from "$lib/components/calls/room/trackAttach";
  import { PILL_OFF_SURFACE, PILL_SURFACE } from "$lib/components/calls/stage/controlStyles";
  import CallPipTile from "./CallPipTile.svelte";
  import { pipTiles } from "./pipTiles";

  interface Props {
    room: CallRoomView;
    noun: CallNoun;
    onLeave: () => void;
  }

  const { room, noun, onLeave }: Props = $props();

  const CONTROL =
    "flex size-8 items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4";
  const ON = "hover:bg-muted hover:text-primary dark:hover:bg-card-foreground/20";
  const OFF = "hover:bg-destructive/25 dark:hover:bg-destructive/40";

  const layout = $derived(pipTiles(room.participants, room.pinnedIdentity));
  const share = $derived(
    room.screenShare?.identity === room.local.identity ? null : room.screenShare,
  );
  const presenter = $derived(
    room.participants.find((participant) => participant.identity === share?.identity),
  );
  const micLabel = $derived(
    room.local.micEnabled
      ? m.calls_stage_microphone_turn_off()
      : m.calls_stage_microphone_turn_on(),
  );
  const cameraLabel = $derived(
    room.local.camEnabled ? m.calls_stage_camera_turn_off() : m.calls_stage_camera_turn_on(),
  );
  const presentingLabel = $derived(
    m.calls_stage_presenting_other({
      name: presenter?.name ?? m.calls_stage_presenter_fallback_name(),
    }),
  );
</script>

<div class="@container flex size-full min-h-0 flex-col gap-1.5 bg-background p-1.5 text-foreground">
  <div class="relative min-h-0 flex-1">
    {#if share}
      <div class="relative size-full overflow-hidden rounded-lg border border-border/70 bg-black">
        <video
          class="absolute inset-0 size-full object-contain"
          autoplay
          playsinline
          muted
          {@attach attachTrack(share.track)}
        ></video>

        <div
          class="absolute bottom-1 left-1 flex max-w-[calc(100%-0.5rem)] items-center gap-1.5 rounded-full bg-background/70 px-1.5 py-0.5 text-[11px] font-medium text-foreground backdrop-blur-md"
        >
          <MonitorUp class="size-3 shrink-0" aria-hidden="true" />
          <span class="truncate">{presentingLabel}</span>
        </div>
      </div>
    {:else}
      <div
        class={cn(
          "grid size-full auto-rows-fr gap-1.5",
          layout.tiles.length > 1 &&
            "@[15rem]:grid-cols-2 @[15rem]:[&>*:last-child:nth-child(odd)]:col-span-2",
        )}
      >
        {#each layout.tiles as participant, index (participant.identity)}
          <CallPipTile {participant} class={cn(index > 0 && "hidden @[15rem]:flex")} />
        {/each}
      </div>

      {#if layout.overflow > 0}
        <span
          class="absolute right-1 top-1 rounded-full bg-background/70 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-foreground backdrop-blur-md"
        >
          {m.calls_stage_filmstrip_overflow({ count: layout.overflow })}
        </span>
      {/if}
    {/if}
  </div>

  <div class="flex shrink-0 items-center justify-center gap-2">
    <button
      type="button"
      class={cn(CONTROL, PILL_SURFACE, room.local.micEnabled ? ON : cn(PILL_OFF_SURFACE, OFF))}
      aria-label={micLabel}
      title={micLabel}
      onclick={() => void room.toggleMic()}
    >
      {#if room.local.micEnabled}
        <Mic />
      {:else}
        <MicOff />
      {/if}
    </button>

    <button
      type="button"
      class={cn(CONTROL, PILL_SURFACE, room.local.camEnabled ? ON : cn(PILL_OFF_SURFACE, OFF))}
      aria-label={cameraLabel}
      title={cameraLabel}
      onclick={() => void room.toggleCamera()}
    >
      {#if room.local.camEnabled}
        <Video />
      {:else}
        <VideoOff />
      {/if}
    </button>

    <Button
      variant="destructive"
      size="icon"
      class="size-8 rounded-full [&_svg]:size-4"
      aria-label={m.calls_stage_leave_the_call({ noun })}
      title={m.calls_stage_leave_the_call({ noun })}
      onclick={onLeave}
    >
      <PhoneOff />
    </Button>
  </div>
</div>
