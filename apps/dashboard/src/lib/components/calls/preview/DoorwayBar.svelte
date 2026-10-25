<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallDeviceKind } from "$lib/components/calls/room/types";
  import type { CallMediaChoice } from "$lib/components/calls/types";
  import type { DoorwayMedia } from "./types";
  import Mic from "@lucide/svelte/icons/mic";
  import MicOff from "@lucide/svelte/icons/mic-off";
  import Video from "@lucide/svelte/icons/video";
  import VideoOff from "@lucide/svelte/icons/video-off";
  import { m } from "@reintersect/copy/messages";
  import ControlButton from "$lib/components/calls/stage/ControlButton.svelte";
  import DevicePill from "$lib/components/calls/stage/DevicePill.svelte";

  interface Props {
    media: DoorwayMedia;
    onMediaChange: (choice: CallMediaChoice) => void;
    action?: Snippet;
    lead?: Snippet;
  }

  const { media, onMediaChange, action, lead }: Props = $props();

  const choice = $derived(media.choice);
  const devices = $derived({
    ...media.devices,
    active: {
      audioinput: choice.deviceIds.audioinput ?? media.devices.active.audioinput,
      videoinput: choice.deviceIds.videoinput ?? media.devices.active.videoinput,
      audiooutput: choice.deviceIds.audiooutput ?? media.devices.active.audiooutput,
    },
  });

  const selectDevice = (kind: CallDeviceKind, deviceId: string) =>
    onMediaChange({ ...choice, deviceIds: { ...choice.deviceIds, [kind]: deviceId } });
</script>

<div
  class="flex w-full max-w-md flex-wrap items-center justify-center gap-2 @3xl/doorway:w-auto @3xl/doorway:max-w-none @3xl/doorway:flex-nowrap"
  role="toolbar"
  aria-label={m.calls_doorway_media_toolbar()}
>
  <DevicePill
    kind="audioinput"
    {devices}
    speakerSelect={media.speakerSelect}
    noiseFilter="unsupported"
    off={!choice.mic}
    onSelect={selectDevice}
    onNoiseFilter={() => undefined}
  >
    <ControlButton
      label={m.calls_doorway_microphone()}
      tooltip={choice.mic
        ? m.calls_doorway_microphone_turn_off()
        : m.calls_doorway_microphone_turn_on()}
      look="segment"
      pressed={choice.mic}
      off={!choice.mic}
      onclick={() => onMediaChange({ ...choice, mic: !choice.mic })}
    >
      {#if choice.mic}
        <Mic class="!size-5" />
      {:else}
        <MicOff class="!size-5" />
      {/if}
    </ControlButton>
  </DevicePill>

  <DevicePill
    kind="videoinput"
    {devices}
    speakerSelect={false}
    noiseFilter="unsupported"
    off={!choice.cam}
    onSelect={selectDevice}
    onNoiseFilter={() => undefined}
  >
    <ControlButton
      label={m.calls_doorway_camera()}
      tooltip={choice.cam ? m.calls_doorway_camera_turn_off() : m.calls_doorway_camera_turn_on()}
      look="segment"
      pressed={choice.cam}
      off={!choice.cam}
      onclick={() => onMediaChange({ ...choice, cam: !choice.cam })}
    >
      {#if choice.cam}
        <Video class="!size-5" />
      {:else}
        <VideoOff class="!size-5" />
      {/if}
    </ControlButton>
  </DevicePill>

  {#if lead}
    <div
      class="order-first flex w-full basis-full justify-center @3xl/doorway:order-none @3xl/doorway:w-auto @3xl/doorway:basis-auto"
    >
      {@render lead()}
    </div>
  {/if}

  {#if action}
    <div class="flex min-w-0 flex-1 justify-end @3xl/doorway:flex-none">
      {@render action()}
    </div>
  {/if}
</div>
