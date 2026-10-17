<script lang="ts">
  import type { CallParticipantView } from "$lib/components/calls/types";
  import MicOff from "@lucide/svelte/icons/mic-off";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { attachTrack } from "$lib/components/calls/room/trackAttach";
  import TileAvatar from "$lib/components/calls/stage/TileAvatar.svelte";

  interface Props {
    participant: CallParticipantView;
    class?: string;
  }

  const { participant, class: className }: Props = $props();
</script>

<div
  class={cn(
    "@container relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded-lg border border-border/70 bg-muted/50",
    className,
  )}
>
  {#if participant.cameraTrack}
    <video
      class={cn("absolute inset-0 size-full object-cover", participant.isLocal && "-scale-x-100")}
      autoplay
      playsinline
      muted
      {@attach attachTrack(participant.cameraTrack)}
    ></video>
  {:else}
    <TileAvatar {participant} sizes="56px" class="size-10 @[12rem]:size-14" />
  {/if}

  <div
    class={cn(
      "pointer-events-none absolute inset-0 rounded-lg border border-brand-600 transition-opacity duration-150 motion-reduce:transition-none dark:border-brand-300",
      participant.isSpeaking ? "opacity-100" : "opacity-0",
    )}
  ></div>

  <div
    class="absolute bottom-1 left-1 flex max-w-[calc(100%-0.5rem)] items-center gap-1 rounded-full bg-background/70 px-1.5 py-0.5 text-[11px] font-medium text-foreground backdrop-blur-md"
  >
    {#if !participant.micEnabled}
      <MicOff class="size-3 shrink-0" aria-label={m.calls_stage_tile_muted()} />
    {/if}

    <span class="truncate">{participant.name}</span>

    {#if participant.isLocal}
      <span class="shrink-0 text-muted-foreground">{m.common_labels_you()}</span>
    {/if}
  </div>
</div>
