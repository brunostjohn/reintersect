import type { HTMLAttributes, HTMLVideoAttributes } from "svelte/elements";

type BooleanAttribute = boolean | "" | null | undefined;

type TooltipPlacement = "top" | "right" | "bottom" | "left" | "none";

export interface MuxVideoTokens {
  drm?: string;
  playback?: string;
  thumbnail?: string;
  storyboard?: string;
}

export interface MuxVideoAttributes extends HTMLVideoAttributes {
  "playback-id"?: string | null;
  "playback-token"?: string | null;
  "stream-type"?: "on-demand" | "live" | "unknown" | null;
  "start-time"?: number | string | null;
  "disable-tracking"?: BooleanAttribute;
  "disable-cookies"?: BooleanAttribute;
  "env-key"?: string | null;
  "max-resolution"?: string | null;
  "min-resolution"?: string | null;
  "prefer-playback"?: "mse" | "native" | null;
  "metadata-video-title"?: string | null;
  "metadata-video-id"?: string | null;
  tokens?: MuxVideoTokens;
}

interface MediaChromeAttributes extends HTMLAttributes<HTMLElement> {
  mediacontroller?: string | null;
}

interface MediaContainerAttributes extends MediaChromeAttributes {
  audio?: BooleanAttribute;
  autohide?: number | string | null;
  autohideovercontrols?: BooleanAttribute;
  breakpoints?: string | null;
  gesturesdisabled?: BooleanAttribute;
  keyboardcontrol?: BooleanAttribute;
}

interface MediaControllerAttributes extends MediaContainerAttributes {
  defaultsubtitles?: BooleanAttribute;
  defaultstreamtype?: "on-demand" | "live" | null;
  defaultduration?: number | string | null;
  fullscreenelement?: string | null;
  hotkeys?: string | null;
  nohotkeys?: BooleanAttribute;
  keysused?: string | null;
  keyboardbackwardseekoffset?: number | string | null;
  keyboardforwardseekoffset?: number | string | null;
  nodefaultstore?: BooleanAttribute;
  nomutedpref?: BooleanAttribute;
  nosubtitleslangpref?: BooleanAttribute;
  novolumepref?: BooleanAttribute;
}

interface MediaChromeButtonAttributes extends MediaChromeAttributes {
  disabled?: BooleanAttribute;
  notooltip?: BooleanAttribute;
  tooltipplacement?: TooltipPlacement | null;
}

interface MediaSeekButtonAttributes extends MediaChromeButtonAttributes {
  seekoffset?: number | string | null;
}

interface MediaRatesAttributes extends MediaChromeButtonAttributes {
  rates?: string | null;
}

interface MediaChromeMenuButtonAttributes extends MediaChromeButtonAttributes {
  invoketarget?: string | null;
}

interface MediaChromeMenuAttributes extends MediaChromeAttributes {
  anchor?: string | null;
  disabled?: BooleanAttribute;
}

interface MediaPlaybackRateMenuAttributes extends MediaChromeMenuAttributes {
  rates?: string | null;
}

interface MediaChromeRangeAttributes extends MediaChromeAttributes {
  disabled?: BooleanAttribute;
}

interface MediaTimeRangeAttributes extends MediaChromeRangeAttributes {
  mediapreviewtime?: number | string | null;
}

interface MediaTimeDisplayAttributes extends MediaChromeAttributes {
  disabled?: BooleanAttribute;
  notoggle?: BooleanAttribute;
  remaining?: BooleanAttribute;
  showduration?: BooleanAttribute;
}

interface MediaPosterImageAttributes extends MediaChromeAttributes {
  placeholdersrc?: string | null;
  src?: string | null;
}

interface MediaLoadingIndicatorAttributes extends MediaChromeAttributes {
  loadingdelay?: number | string | null;
}

declare module "svelte/elements" {
  export interface HTMLAttributes<T extends EventTarget> {
    noautohide?: BooleanAttribute;
  }

  export interface SvelteHTMLElements {
    "mux-video": MuxVideoAttributes;
    "media-controller": MediaControllerAttributes;
    "media-control-bar": MediaChromeAttributes;
    "media-play-button": MediaChromeButtonAttributes;
    "media-seek-backward-button": MediaSeekButtonAttributes;
    "media-seek-forward-button": MediaSeekButtonAttributes;
    "media-mute-button": MediaChromeButtonAttributes;
    "media-volume-range": MediaChromeRangeAttributes;
    "media-time-display": MediaTimeDisplayAttributes;
    "media-duration-display": MediaChromeAttributes;
    "media-time-range": MediaTimeRangeAttributes;
    "media-captions-button": MediaChromeButtonAttributes;
    "media-captions-menu": MediaChromeMenuAttributes;
    "media-captions-menu-button": MediaChromeMenuButtonAttributes;
    "media-playback-rate-button": MediaRatesAttributes;
    "media-playback-rate-menu": MediaPlaybackRateMenuAttributes;
    "media-playback-rate-menu-button": MediaChromeMenuButtonAttributes;
    "media-pip-button": MediaChromeButtonAttributes;
    "media-fullscreen-button": MediaChromeButtonAttributes;
    "media-poster-image": MediaPosterImageAttributes;
    "media-preview-thumbnail": MediaChromeAttributes;
    "media-loading-indicator": MediaLoadingIndicatorAttributes;
  }
}
