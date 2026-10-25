<script lang="ts">
  import type {
    CallDeviceKind,
    CallDevices,
    NoiseFilterState,
  } from "$lib/components/calls/room/types";
  import Check from "@lucide/svelte/icons/check";
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Dropdown } from "@reintersect/ui";
  import { OFF_HOVER } from "./controlStyles";

  interface Props {
    kind: "audioinput" | "videoinput";
    devices: CallDevices;
    speakerSelect: boolean;
    noiseFilter: NoiseFilterState;
    off?: boolean;
    onSelect: (kind: CallDeviceKind, deviceId: string) => void;
    onNoiseFilter: (on: boolean) => void;
  }

  const {
    kind,
    devices,
    speakerSelect,
    noiseFilter,
    off = false,
    onSelect,
    onNoiseFilter,
  }: Props = $props();

  const HEADINGS: Record<CallDeviceKind, string> = {
    audioinput: m.calls_stage_microphone(),
    videoinput: m.calls_stage_camera(),
    audiooutput: m.calls_stage_speaker(),
  };

  const groupKinds: readonly CallDeviceKind[] = $derived(
    kind === "audioinput" && speakerSelect ? ["audioinput", "audiooutput"] : [kind],
  );
  const groups = $derived(
    groupKinds.map((groupKind) => ({ kind: groupKind, items: devices[groupKind] })),
  );
</script>

<Dropdown.Root>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <Button
        {...props}
        variant="ghost"
        size="icon"
        aria-label={m.calls_stage_device_settings({ device: HEADINGS[kind] })}
        class={cn(
          "h-full w-8 rounded-l-none rounded-r-full bg-card-foreground/[0.06] pr-1 text-muted-foreground hover:bg-card-foreground/15 hover:text-primary",
          off && cn("bg-destructive/10 text-destructive dark:text-red-400", OFF_HOVER),
        )}
      >
        <ChevronUp class="!size-4" />
      </Button>
    {/snippet}
  </Dropdown.Trigger>

  <Dropdown.Content side="top" align="end" sideOffset={10} class="max-w-72">
    {#each groups as group, index (group.kind)}
      {#if index > 0}
        <Dropdown.Separator />
      {/if}

      <Dropdown.Group>
        <Dropdown.GroupHeading>{HEADINGS[group.kind]}</Dropdown.GroupHeading>

        {#each group.items as device, deviceIndex (device.deviceId)}
          <Dropdown.Item onSelect={() => onSelect(group.kind, device.deviceId)}>
            <span class="truncate"
              >{device.label ||
                m.calls_stage_device_fallback_name({
                  device: HEADINGS[group.kind],
                  number: deviceIndex + 1,
                })}</span
            >
            <Check
              class={cn(
                "ml-3 shrink-0",
                devices.active[group.kind] !== device.deviceId && "text-transparent",
              )}
            />
          </Dropdown.Item>
        {:else}
          <Dropdown.Item disabled>{m.calls_stage_device_none_found()}</Dropdown.Item>
        {/each}
      </Dropdown.Group>
    {/each}

    {#if kind === "audioinput" && noiseFilter !== "unsupported"}
      <Dropdown.Separator />

      <Dropdown.CheckboxItem
        checked={noiseFilter === "on"}
        onCheckedChange={(checked) => onNoiseFilter(checked)}
      >
        {m.calls_stage_noise_cancellation()}
      </Dropdown.CheckboxItem>
    {/if}
  </Dropdown.Content>
</Dropdown.Root>
