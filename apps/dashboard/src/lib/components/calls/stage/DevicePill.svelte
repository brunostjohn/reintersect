<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    CallDeviceKind,
    CallDevices,
    NoiseFilterState,
  } from "$lib/components/calls/room/types";
  import { cn } from "@reintersect/ui/utils";
  import { PILL_OFF_SURFACE, PILL_SURFACE } from "./controlStyles";
  import DeviceMenu from "./DeviceMenu.svelte";

  interface Props {
    kind: "audioinput" | "videoinput";
    devices: CallDevices;
    speakerSelect: boolean;
    noiseFilter: NoiseFilterState;
    off: boolean;
    onSelect: (kind: CallDeviceKind, deviceId: string) => void;
    onNoiseFilter: (on: boolean) => void;
    children: Snippet;
  }

  const {
    kind,
    devices,
    speakerSelect,
    noiseFilter,
    off,
    onSelect,
    onNoiseFilter,
    children,
  }: Props = $props();
</script>

<div
  class={cn("flex h-12 items-stretch rounded-full", PILL_SURFACE, off && PILL_OFF_SURFACE)}
  data-join-key={kind}
>
  {@render children()}
  <DeviceMenu {kind} {devices} {speakerSelect} {noiseFilter} {off} {onSelect} {onNoiseFilter} />
</div>
