<script lang="ts">
  import type { CallDeviceKind, CallDevices } from "$lib/components/calls/room/types";
  import type { StageCaptions } from "./live";
  import type { OffRecordToggle } from "./offRecordToggle.svelte";
  import Captions from "@lucide/svelte/icons/captions";
  import CaptionsOff from "@lucide/svelte/icons/captions-off";
  import Ear from "@lucide/svelte/icons/ear";
  import EarOff from "@lucide/svelte/icons/ear-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import LogOut from "@lucide/svelte/icons/log-out";
  import Quote from "@lucide/svelte/icons/quote";
  import SwitchCamera from "@lucide/svelte/icons/switch-camera";
  import Users from "@lucide/svelte/icons/users";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import ControlSheet from "./ControlSheet.svelte";
  import ControlSheetRow from "./ControlSheetRow.svelte";
  import { SHEET_SEPARATOR } from "./controlStyles";
  import { useOnTheRecord } from "./live";

  interface Props {
    devices: CallDevices;
    onSwitchDevice: (kind: CallDeviceKind, deviceId: string) => void;
    onOpenPeople: () => void;
    onLeave?: () => void;
    captions?: StageCaptions;
    offRecord?: OffRecordToggle;
  }

  const { devices, onSwitchDevice, onOpenPeople, onLeave, captions, offRecord }: Props = $props();

  const record = useOnTheRecord();

  const nextCamera = $derived.by(() => {
    const cameras = devices.videoinput;
    const activeIndex = cameras.findIndex(({ deviceId }) => deviceId === devices.active.videoinput);

    return cameras.length > 1 ? cameras[(activeIndex + 1) % cameras.length] : undefined;
  });

  const flipCamera = () => {
    if (nextCamera) onSwitchDevice("videoinput", nextCamera.deviceId);
  };
</script>

<ControlSheet title={m.calls_stage_more()}>
  {#snippet trigger(props: Record<string, unknown>)}
    <Button
      {...props}
      variant="ghost"
      size="icon"
      aria-label={m.calls_stage_more()}
      class="size-10 rounded-full text-primary hover:bg-muted/70 hover:text-primary data-[state=open]:bg-muted/70"
    >
      <Ellipsis class="!size-5" />
    </Button>
  {/snippet}

  {#snippet children(choose: (action: () => void) => void)}
    <ControlSheetRow
      icon={SwitchCamera}
      label={m.calls_stage_flip_camera()}
      disabled={nextCamera === undefined}
      onclick={() => choose(flipCamera)}
    />
    <ControlSheetRow
      icon={Users}
      label={m.common_labels_people()}
      onclick={() => choose(onOpenPeople)}
    />

    {#if record?.available}
      <ControlSheetRow
        icon={Quote}
        label={m.calls_stage_record_menu()}
        onclick={() => choose(() => record.show("menu"))}
      />
    {/if}

    {#if captions?.offered}
      <ControlSheetRow
        icon={captions.shown ? CaptionsOff : Captions}
        label={captions.shown
          ? m.calls_stage_captions_turn_off()
          : m.calls_stage_captions_turn_on()}
        hint={captions.hint ?? undefined}
        disabled={captions.blocked !== null}
        onclick={() => choose(captions.toggle)}
      />
    {/if}

    {#if offRecord}
      <ControlSheetRow
        icon={offRecord.off ? Ear : EarOff}
        label={offRecord.off ? m.calls_stage_on_record_go() : m.calls_stage_off_record_go()}
        hint={offRecord.off ? m.calls_stage_on_record_go_hint() : m.calls_stage_off_record_go_hint()}
        disabled={offRecord.pending}
        onclick={() => choose(() => void offRecord.toggle())}
      />
    {/if}

    {#if onLeave}
      <hr class={SHEET_SEPARATOR}>
      <ControlSheetRow
        icon={LogOut}
        label={m.calls_stage_leave()}
        hint={m.calls_stage_leave_hint()}
        onclick={() => choose(onLeave)}
      />
    {/if}
  {/snippet}
</ControlSheet>
