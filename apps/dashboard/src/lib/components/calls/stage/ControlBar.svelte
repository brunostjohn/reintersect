<script lang="ts">
  import type {
    CallCapabilities,
    CallDeviceKind,
    CallDevices,
    CallLocalState,
  } from "$lib/components/calls/room/types";
  import type { CallViewerKind } from "$lib/components/calls/types";
  import type { StageCaptions } from "./live";
  import type { OffRecordToggle } from "./offRecordToggle.svelte";
  import type { CallEndControl } from "./types";
  import Captions from "@lucide/svelte/icons/captions";
  import CaptionsOff from "@lucide/svelte/icons/captions-off";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import Mic from "@lucide/svelte/icons/mic";
  import MicOff from "@lucide/svelte/icons/mic-off";
  import MonitorUp from "@lucide/svelte/icons/monitor-up";
  import MonitorX from "@lucide/svelte/icons/monitor-x";
  import Video from "@lucide/svelte/icons/video";
  import VideoOff from "@lucide/svelte/icons/video-off";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { useCallNoun } from "$lib/components/calls/callNoun.svelte";
  import ControlButton from "./ControlButton.svelte";
  import DevicePill from "./DevicePill.svelte";
  import LeaveMenu from "./LeaveMenu.svelte";
  import MoreMenu from "./MoreMenu.svelte";
  import MorePill from "./MorePill.svelte";
  import StepOutPicker from "./StepOutPicker.svelte";

  interface Props {
    local: CallLocalState;
    devices: CallDevices;
    capabilities: CallCapabilities;
    end: CallEndControl;
    viewer: CallViewerKind;
    panelOpen: boolean;
    phone?: boolean;
    onToggleMic: () => void;
    onToggleCamera: () => void;
    onToggleScreenShare: () => void;
    onTogglePanel: () => void;
    onOpenPeople: () => void;
    onSwitchDevice: (kind: CallDeviceKind, deviceId: string) => void;
    onNoiseFilter: (on: boolean) => void;
    onLeave: () => void;
    onEnd: () => void;
    onStepOut?: (untilMs: number) => void;
    stepOutOpen?: boolean;
    captions?: StageCaptions;
    offRecord?: OffRecordToggle;
    class?: string;
  }

  let {
    local,
    devices,
    capabilities,
    end,
    viewer,
    panelOpen,
    phone = false,
    onToggleMic,
    onToggleCamera,
    onToggleScreenShare,
    onTogglePanel,
    onOpenPeople,
    onSwitchDevice,
    onNoiseFilter,
    onLeave,
    onEnd,
    onStepOut,
    stepOutOpen = $bindable(false),
    captions,
    offRecord,
    class: className,
  }: Props = $props();

  const callNoun = useCallNoun();

  let leaveAnchor = $state<HTMLElement | null>(null);

  const openStepOut = $derived(onStepOut ? () => (stepOutOpen = true) : undefined);
  const captionsShown = $derived(captions?.shown ?? false);
  const captionsTooltip = $derived.by(() => {
    if (captions?.hint) return captions.hint;

    return captionsShown ? m.calls_stage_captions_turn_off() : m.calls_stage_captions_turn_on();
  });
</script>

{#snippet micButton(look: "tray" | "segment")}
  <ControlButton
    label={m.calls_stage_microphone()}
    tooltip={local.micEnabled
      ? m.calls_stage_microphone_turn_off()
      : m.calls_stage_microphone_turn_on()}
    {look}
    pressed={local.micEnabled}
    off={!local.micEnabled}
    shortcut={{ meta: true, keys: "D" }}
    onclick={onToggleMic}
  >
    {#if local.micEnabled}
      <Mic class="!size-5" />
    {:else}
      <MicOff class="!size-5" />
    {/if}
  </ControlButton>
{/snippet}

{#snippet cameraButton(look: "tray" | "segment")}
  <ControlButton
    label={m.calls_stage_camera()}
    tooltip={local.camEnabled ? m.calls_stage_camera_turn_off() : m.calls_stage_camera_turn_on()}
    {look}
    pressed={local.camEnabled}
    off={!local.camEnabled}
    shortcut={{ meta: true, keys: "E" }}
    onclick={onToggleCamera}
  >
    {#if local.camEnabled}
      <Video class="!size-5" />
    {:else}
      <VideoOff class="!size-5" />
    {/if}
  </ControlButton>
{/snippet}

{#snippet captionsButton(control: StageCaptions)}
  <ControlButton
    label={m.calls_stage_captions()}
    tooltip={captionsTooltip}
    look="pill"
    pressed={captionsShown}
    active={captionsShown}
    disabled={control.blocked !== null}
    shortcut={control.blocked === null ? { keys: "C" } : undefined}
    onclick={control.toggle}
  >
    {#if control.blocked === null}
      <Captions class="!size-5" />
    {:else}
      <CaptionsOff class="!size-5" />
    {/if}
  </ControlButton>
{/snippet}

{#snippet panelButton(look: "tray" | "pill")}
  <ControlButton
    label={m.calls_stage_panel_chat_and_people()}
    tooltip={m.calls_stage_panel_chat_and_people()}
    {look}
    pressed={panelOpen}
    active={panelOpen}
    shortcut={{ meta: true, shift: true, keys: "K" }}
    onclick={onTogglePanel}
  >
    <MessagesSquare class="!size-5" />
  </ControlButton>
{/snippet}

<div
  class={cn(
    phone
      ? "flex items-center gap-1 rounded-xl border border-card-foreground/15 bg-primary-foreground/90 p-1.5 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
      : "flex items-center gap-2",
    className,
  )}
  role="toolbar"
  aria-label={m.calls_stage_controls_label({ noun: callNoun() })}
  data-join-bar
  data-viewer={viewer}
>
  {#if phone}
    {@render micButton("tray")}
    {@render cameraButton("tray")}
    {@render panelButton("tray")}

    <MoreMenu
      {devices}
      {onSwitchDevice}
      {onOpenPeople}
      onLeave={end.primary ? onLeave : undefined}
      {captions}
      {offRecord}
    />

    <LeaveMenu {end} compact {onLeave} {onEnd} onStepOut={openStepOut} />
  {:else}
    <DevicePill
      kind="audioinput"
      {devices}
      speakerSelect={capabilities.speakerSelect}
      noiseFilter={local.noiseFilter}
      off={!local.micEnabled}
      onSelect={onSwitchDevice}
      {onNoiseFilter}
    >
      {@render micButton("segment")}
    </DevicePill>

    <DevicePill
      kind="videoinput"
      {devices}
      speakerSelect={false}
      noiseFilter="unsupported"
      off={!local.camEnabled}
      onSelect={onSwitchDevice}
      {onNoiseFilter}
    >
      {@render cameraButton("segment")}
    </DevicePill>

    {#if capabilities.screenShare}
      <ControlButton
        label={m.calls_stage_share_screen()}
        tooltip={local.screenShareEnabled
          ? m.calls_stage_share_screen_stop()
          : m.calls_stage_share_screen_start()}
        look="pill"
        pressed={local.screenShareEnabled}
        active={local.screenShareEnabled}
        shortcut={{ meta: true, shift: true, keys: "S" }}
        onclick={onToggleScreenShare}
      >
        {#if local.screenShareEnabled}
          <MonitorX class="!size-5" />
        {:else}
          <MonitorUp class="!size-5" />
        {/if}
      </ControlButton>
    {/if}

    {#if captions?.offered}
      {@render captionsButton(captions)}
    {/if}

    {@render panelButton("pill")}

    {#if offRecord}
      <MorePill {offRecord} />
    {/if}

    <div bind:this={leaveAnchor} class="flex">
      <LeaveMenu {end} {onLeave} {onEnd} onStepOut={openStepOut} />
    </div>
  {/if}
</div>

{#if onStepOut}
  <StepOutPicker bind:open={stepOutOpen} {phone} anchor={leaveAnchor} {onStepOut} />
{/if}
