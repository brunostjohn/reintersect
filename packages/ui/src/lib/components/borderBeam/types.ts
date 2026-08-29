import type { Snippet } from "svelte";
import type {
  BorderBeamColorVariant,
  BorderBeamSize,
  BorderBeamTheme,
} from "#lib/components/borderBeam/vendor/types.js";

export interface BorderBeamProps {
  /** Content the beam wraps. Its own border radius is detected automatically. */
  children: Snippet;
  /** Whether the glow breathes inside the element or blooms outward past it. */
  size?: Extract<BorderBeamSize, "pulse-inner" | "pulse-outside">;
  /** Color palette for the glow. */
  colorVariant?: BorderBeamColorVariant;
  /** Background the glow adapts to; "auto" follows `prefers-color-scheme`. */
  theme?: BorderBeamTheme;
  /** Disable the hue-shift cycle. Always on for the `mono` palette. */
  staticColors?: boolean;
  /** Breathing period in seconds. */
  duration?: number;
  /** Whether the beam is playing. Turning it off fades out, then stops painting. */
  active?: boolean;
  /** Overrides the detected border radius, in pixels. */
  borderRadius?: number;
  /** Glow brightness multiplier. */
  brightness?: number;
  /** Glow saturation multiplier. */
  saturation?: number;
  /**
   * Hue the palette is rotated onto, in degrees. Without it the palette cycles the full
   * wheel; with it the glow stays that colour and only drifts within `hueRange` of it.
   */
  anchorHue?: number;
  /** How far the hue drifts either side of `anchorHue`, in degrees. Ignored without one. */
  hueRange?: number;
  /** Overall intensity of the beam layers, 0 to 1. Never affects the children. */
  strength?: number;
  class?: string;
  onActivate?: () => void;
  onDeactivate?: () => void;
}
