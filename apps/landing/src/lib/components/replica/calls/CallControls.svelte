<script lang="ts">
  import Icon from "$lib/components/Icon.svelte";
  import { TARGETS } from "$lib/components/replica/targets";
  import CallGlyph from "./CallGlyph.svelte";
  import {
    DEVICE_CHEVRON,
    DEVICE_CHEVRON_OFF,
    DEVICE_PILL,
    DEVICE_PILL_OFF,
    LEAVE_CHEVRON,
    LEAVE_PRIMARY,
    PILL,
    PILL_ACTIVE,
    SEGMENT,
    SEGMENT_OFF,
    TRAY,
    TRAY_LEAVE,
    TRAY_OFF,
  } from "./controls";
  import { CALL_COPY } from "./strings";

  interface Props {
    muted: boolean;
    panelOpen: boolean;
    compact: boolean;
  }

  const { muted, panelOpen, compact }: Props = $props();
</script>

{#if compact}
  <div
    class="flex items-center gap-1 rounded-xl border border-card-foreground/15 bg-primary-foreground/90 p-1.5 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75"
    data-call-controls="tray"
  >
    <span class={muted ? TRAY_OFF : TRAY}>
      <CallGlyph id={muted ? "mic-off" : "mic"} size={20} />
    </span>
    <span class={TRAY_OFF}><CallGlyph id="video-off" size={20} /></span>
    <span class={TRAY}><Icon id="messages-square" size={20} /></span>
    <span class={TRAY}><Icon id="ellipsis" size={20} /></span>
    <span class={TRAY_LEAVE} data-demo={TARGETS.callLeave}>
      <CallGlyph id="phone-off" size={16} />
    </span>
  </div>
{:else}
  <div class="flex items-center gap-2" data-call-controls="bar">
    <div class={muted ? DEVICE_PILL_OFF : DEVICE_PILL}>
      <span class={muted ? SEGMENT_OFF : SEGMENT}>
        <CallGlyph id={muted ? "mic-off" : "mic"} size={20} />
      </span>
      <span class={muted ? DEVICE_CHEVRON_OFF : DEVICE_CHEVRON}>
        <CallGlyph id="chevron-up" size={16} />
      </span>
    </div>

    <div class={DEVICE_PILL_OFF}>
      <span class={SEGMENT_OFF}><CallGlyph id="video-off" size={20} /></span>
      <span class={DEVICE_CHEVRON_OFF}><CallGlyph id="chevron-up" size={16} /></span>
    </div>

    <span class={PILL}><CallGlyph id="monitor-up" size={20} /></span>
    <span class={PILL_ACTIVE}><CallGlyph id="captions" size={20} /></span>

    <span class={panelOpen ? PILL_ACTIVE : PILL}>
      <Icon id="messages-square" size={20} />
    </span>

    <span class={PILL}><Icon id="ellipsis" size={20} /></span>

    <div class="flex h-12 items-stretch rounded-full shadow-md">
      <span class={LEAVE_PRIMARY} data-demo={TARGETS.callLeave}>
        <CallGlyph id="phone-off" size={20} />
        <span>{CALL_COPY.leave}</span>
      </span>
      <span class={LEAVE_CHEVRON}><CallGlyph id="chevron-up" size={16} /></span>
    </div>
  </div>
{/if}
