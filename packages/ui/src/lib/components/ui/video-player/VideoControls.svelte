<script lang="ts" module>
  export const VIDEO_CONTROLLER_BREAKPOINTS = "row:480 md:640";

  export const VIDEO_CHROME_HEIGHT_CLASS =
    "[--video-chrome-height:52px] [&:not([breakpointrow])]:[--video-chrome-height:100px]";

  export const VIDEO_CHROME_AUTOHIDE_CLASS =
    "transition-opacity duration-[180ms] motion-reduce:transition-none [media-controller[userinactive]:not([mediapaused])_&]:pointer-events-none [media-controller[userinactive]:not([mediapaused])_&]:opacity-0";
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import Captions from "@lucide/svelte/icons/captions";
  import CaptionsOff from "@lucide/svelte/icons/captions-off";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import Maximize from "@lucide/svelte/icons/maximize";
  import Minimize from "@lucide/svelte/icons/minimize";
  import Pause from "@lucide/svelte/icons/pause";
  import PictureInPicture from "@lucide/svelte/icons/picture-in-picture";
  import PictureInPicture2 from "@lucide/svelte/icons/picture-in-picture-2";
  import Play from "@lucide/svelte/icons/play";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import Volume from "@lucide/svelte/icons/volume";
  import Volume1 from "@lucide/svelte/icons/volume-1";
  import Volume2 from "@lucide/svelte/icons/volume-2";
  import VolumeX from "@lucide/svelte/icons/volume-x";
  import { m } from "@reintersect/copy/messages";
  import * as Dropdown from "#lib/components/ui/dropdown-menu/index.js";
  import * as Tooltip from "#lib/components/ui/tooltip/index.js";
  import { cn } from "#lib/utils.js";
  import { FLOATING_SURFACE_GLASS_LAYER_CLASS, FLOATING_SURFACE_SHELL_CLASS } from "./glass.ts";
  import { MediaState } from "./mediaState.svelte.ts";
  import VideoCaptionsGroup from "./VideoCaptionsGroup.svelte";
  import VideoMenuButton from "./VideoMenuButton.svelte";
  import VideoRateGroup from "./VideoRateGroup.svelte";

  interface Props {
    phone: boolean;
    timeRangeOverlay?: Snippet;
  }

  type ControlTag =
    | "media-play-button"
    | "media-seek-backward-button"
    | "media-seek-forward-button"
    | "media-mute-button"
    | "media-pip-button"
    | "media-fullscreen-button";

  interface ControlOptions {
    tag: ControlTag;
    label: string;
    icons: Snippet;
    seekoffset?: string;
  }

  const { phone, timeRangeOverlay }: Props = $props();

  const media = new MediaState();

  const playLabel = $derived(media.paused ? m.video_controls_play() : m.video_controls_pause());
  const muteLabel = $derived(media.muted ? m.video_controls_unmute() : m.video_controls_mute());
  const fullscreenLabel = $derived(
    media.fullscreen ? m.video_controls_exit_fullscreen() : m.video_controls_fullscreen(),
  );
  const iconSize = $derived(phone ? 24 : 18);

  const slotted = (slot: string) => ({ slot, size: iconSize, class: "fill-none" });
  const rateLabel = $derived(m.video_controls_speed_rate({ rate: String(media.playbackRate) }));

  const CHASSIS_STYLE = [
    "--media-primary-color: hsl(var(--primary))",
    "--media-secondary-color: transparent",
    "--media-icon-color: hsl(var(--primary))",
    "--media-text-color: hsl(var(--primary))",
    "--media-control-background: transparent",
    "--media-control-hover-background: transparent",
    "--media-tooltip-display: none",
    "--media-focus-box-shadow: inset 0 0 0 2px hsl(var(--ring))",
    // i18n-ignore: CSS font stack, not copy
    '--media-font-family: geist-sans, ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"',
    "--media-font-size: 13px",
    "--media-font-weight: 400",
    "--media-range-track-height: 3px",
    "--media-range-track-border-radius: 9999px",
    "--media-range-track-background: hsl(var(--primary) / 0.2)",
    "--media-range-bar-color: hsl(var(--primary))",
    "--media-time-range-buffered-color: hsl(var(--primary) / 0.3)",
    "--media-range-thumb-width: 12px",
    "--media-range-thumb-height: 12px",
    "--media-range-thumb-border-radius: 9999px",
    "--media-range-thumb-background: hsl(var(--primary))",
    "--media-range-thumb-box-shadow: none",
    "--media-preview-thumbnail-border-radius: 6px",
    "--media-preview-thumbnail-border: 1px solid hsl(var(--card-foreground) / 0.15)",
    "--media-preview-time-background: hsl(var(--muted) / 0.92)",
    "--media-preview-time-border-radius: 9999px",
    "--media-preview-time-padding: 2px 8px",
    "--media-preview-time-text-shadow: none",
  ].join("; ");

  const BUTTON_STYLE = "--media-control-hover-background: hsl(var(--muted) / 0.6)";

  const TIME_RANGE_STYLE = "--media-font-size: 12px";

  const DESKTOP_SIZING = [
    "--media-button-icon-width: 18px",
    "--media-button-icon-height: 18px",
    "--media-control-padding: 7px",
    "--media-control-height: 32px",
    "--video-text-control-height: 18px",
    "--video-menu-button-size: 32px",
  ].join("; ");

  const PHONE_SIZING = [
    "--media-button-icon-width: 24px",
    "--media-button-icon-height: 24px",
    "--media-control-padding: 10px",
    "--media-control-height: 44px",
    "--video-text-control-height: 24px",
    "--video-menu-button-size: 44px",
  ].join("; ");

  const HIDDEN_CHROME_INERT_CLASS =
    "[media-controller[userinactive]:not([mediapaused])_&]:pointer-events-none";

  const ISLANDS_CLASS = cn(
    "pointer-events-none absolute inset-x-2.5 bottom-2.5 z-20 flex gap-1.5",
    VIDEO_CHROME_AUTOHIDE_CLASS,
  );

  const ISLAND_CLASS = cn(
    FLOATING_SURFACE_SHELL_CLASS,
    FLOATING_SURFACE_GLASS_LAYER_CLASS,
    "pointer-events-auto flex items-center gap-0 p-1 text-primary",
    HIDDEN_CHROME_INERT_CLASS,
  );

  const SCRUBBER_ISLAND_CLASS = cn(ISLAND_CLASS, "min-w-0 px-1.5");

  const CONTROL_CLASS = cn("rounded-full transition-colors", HIDDEN_CHROME_INERT_CLASS);

  const TIME_CLASS =
    "pointer-events-none shrink-0 px-1.5 tabular-nums [--media-control-height:var(--video-text-control-height)] [--media-cursor:default]";

  const VOLUME_CLASS = cn(
    "mr-1.5 w-14 [--media-range-thumb-opacity:0] focus-within:[--media-range-thumb-opacity:1] [media-control-bar:hover_&]:[--media-range-thumb-opacity:1] [media-controller:not([breakpointmd])_&]:hidden",
    HIDDEN_CHROME_INERT_CLASS,
  );

  const SEEK_OFFSET = "10";

  const NARROW_SCRUBBER_CLASS =
    "[media-controller:not([breakpointrow])_&]:order-first [media-controller:not([breakpointrow])_&]:basis-full";
</script>

{#snippet control({ tag, label, icons, seekoffset }: ControlOptions)}
  <Tooltip.Root delayDuration={700}>
    <Tooltip.Trigger>
      {#snippet child({ props })}
        <svelte:element
          this={tag}
          {...props}
          notooltip
          {seekoffset}
          class={CONTROL_CLASS}
          style={BUTTON_STYLE}
        >
          {@render icons()}
        </svelte:element>
      {/snippet}
    </Tooltip.Trigger>
    <Tooltip.Portal>
      <Tooltip.Content side="bottom" sideOffset={8} collisionPadding={8}>{label}</Tooltip.Content>
    </Tooltip.Portal>
  </Tooltip.Root>
{/snippet}

{#snippet scrubber()}
  <media-time-display notoggle class={TIME_CLASS}></media-time-display>
  <div class="relative flex min-w-0 flex-1 items-center self-stretch">
    <media-time-range
      class={cn("min-w-0 flex-1", HIDDEN_CHROME_INERT_CLASS)}
      style={TIME_RANGE_STYLE}
    ></media-time-range>
    {#if timeRangeOverlay}
      <div class="pointer-events-none absolute inset-0">
        {@render timeRangeOverlay()}
      </div>
    {/if}
  </div>
  <media-duration-display class={TIME_CLASS}></media-duration-display>
{/snippet}

{#snippet playIcons()}
  <Play {...slotted("play")} />
  <Pause {...slotted("pause")} />
{/snippet}

{#snippet seekLabel(Icon: typeof RotateCcw)}
  <span slot="icon" class="relative inline-flex items-center justify-center">
    <Icon size={iconSize} />
    <span
      class="absolute inset-0 flex items-center justify-center text-[8px] font-semibold tabular-nums leading-none"
      >{SEEK_OFFSET}</span
    >
  </span>
{/snippet}

{#snippet seekBackwardIcons()}
  {@render seekLabel(RotateCcw)}
{/snippet}

{#snippet seekForwardIcons()}
  {@render seekLabel(RotateCw)}
{/snippet}

{#snippet muteIcons()}
  <VolumeX {...slotted("off")} />
  <Volume {...slotted("low")} />
  <Volume1 {...slotted("medium")} />
  <Volume2 {...slotted("high")} />
{/snippet}

{#snippet pipIcons()}
  <PictureInPicture2 {...slotted("enter")} />
  <PictureInPicture {...slotted("exit")} />
{/snippet}

{#snippet fullscreenIcons()}
  <Maximize {...slotted("enter")} />
  <Minimize {...slotted("exit")} />
{/snippet}

{#snippet captionsGlyph()}
  {#if media.subtitlesShowing.length > 0}
    <Captions size={iconSize} />
  {:else}
    <CaptionsOff size={iconSize} />
  {/if}
{/snippet}

{#snippet rateText()}
  <span class={cn("tabular-nums", rateLabel.length >= 5 ? "text-[11px]" : "text-xs")}
    >{rateLabel}</span
  >
{/snippet}

{#snippet rateMenu()}
  <VideoRateGroup {media} />
{/snippet}

{#snippet captionsMenu()}
  <VideoCaptionsGroup {media} />
{/snippet}

{#snippet moreMenu()}
  <VideoRateGroup {media} />
  {#if media.subtitlesList.length > 0}
    <Dropdown.Separator />
    <VideoCaptionsGroup {media} />
  {/if}
{/snippet}

{#if phone}
  <div
    {@attach media.attach}
    class={cn(ISLANDS_CLASS, "flex-col font-sans")}
    style={`${CHASSIS_STYLE}; ${PHONE_SIZING}`}
  >
    <media-control-bar class={cn(SCRUBBER_ISLAND_CLASS, "h-10 w-full py-0")}>
      {@render scrubber()}
    </media-control-bar>
    <media-control-bar class={cn(ISLAND_CLASS, "w-full")}>
      {@render control({ tag: "media-play-button", label: playLabel, icons: playIcons })}
      {@render control({ tag: "media-mute-button", label: muteLabel, icons: muteIcons })}
      <span class="flex-1"></span>
      <VideoMenuButton
        {media}
        label={m.video_controls_more()}
        menu={moreMenu}
        class={HIDDEN_CHROME_INERT_CLASS}
      >
        <Ellipsis size={iconSize} />
      </VideoMenuButton>
      {@render control({
        tag: "media-fullscreen-button",
        label: fullscreenLabel,
        icons: fullscreenIcons,
      })}
    </media-control-bar>
  </div>
{:else}
  <div
    {@attach media.attach}
    class={cn(ISLANDS_CLASS, "flex-wrap items-center justify-between font-sans")}
    style={`${CHASSIS_STYLE}; ${DESKTOP_SIZING}`}
  >
    <media-control-bar class={cn(ISLAND_CLASS, "h-[42px] shrink-0")}>
      {@render control({ tag: "media-play-button", label: playLabel, icons: playIcons })}
      {@render control({
        tag: "media-seek-backward-button",
        label: m.video_controls_seek_back(),
        icons: seekBackwardIcons,
        seekoffset: SEEK_OFFSET,
      })}
      {@render control({
        tag: "media-seek-forward-button",
        label: m.video_controls_seek_forward(),
        icons: seekForwardIcons,
        seekoffset: SEEK_OFFSET,
      })}
      {@render control({ tag: "media-mute-button", label: muteLabel, icons: muteIcons })}
      <media-volume-range
        class={VOLUME_CLASS}
        style="--media-range-thumb-width: 10px; --media-range-thumb-height: 10px; --media-range-bar-color: hsl(var(--primary) / 0.6)"
      ></media-volume-range>
    </media-control-bar>
    <media-control-bar class={cn(SCRUBBER_ISLAND_CLASS, "h-[42px] flex-1", NARROW_SCRUBBER_CLASS)}>
      {@render scrubber()}
    </media-control-bar>
    <media-control-bar class={cn(ISLAND_CLASS, "h-[42px] shrink-0")}>
      <VideoMenuButton
        {media}
        label={m.video_controls_captions()}
        menu={captionsMenu}
        disabled={media.subtitlesList.length === 0}
        class={HIDDEN_CHROME_INERT_CLASS}
      >
        {@render captionsGlyph()}
      </VideoMenuButton>
      <VideoMenuButton
        {media}
        label={m.video_controls_speed()}
        menu={rateMenu}
        class={HIDDEN_CHROME_INERT_CLASS}
      >
        {@render rateText()}
      </VideoMenuButton>
      {@render control({ tag: "media-pip-button", label: m.video_controls_pip(), icons: pipIcons })}
      {@render control({
        tag: "media-fullscreen-button",
        label: fullscreenLabel,
        icons: fullscreenIcons,
      })}
    </media-control-bar>
  </div>
{/if}
