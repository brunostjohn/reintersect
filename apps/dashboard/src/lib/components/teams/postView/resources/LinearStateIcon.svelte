<script module lang="ts">
  import { Array, Option } from "effect";

  export type LinearStateGlyph = "check" | "cross" | "dashedRing" | "ring" | "triage" | "wedge";

  interface Hsl {
    readonly hue: number;
    readonly saturation: number;
    readonly lightness: number;
  }

  const GLYPHS: Record<string, LinearStateGlyph | undefined> = {
    backlog: "dashedRing",
    canceled: "cross",
    completed: "check",
    duplicate: "cross",
    started: "wedge",
    triage: "triage",
    unstarted: "ring",
  };

  export const linearStateGlyph = (stateType: string | null | undefined) =>
    GLYPHS[(stateType ?? "").trim().toLowerCase()] ?? null;

  export const CARD_LIGHT = "#ffffff";
  export const CARD_DARK = "#09090b";

  const MIN_CONTRAST = 3;
  const CLAMP_STEPS = 50;
  const HUE_TURNS = 6;
  const SRGB_KNEE = 0.040_45;

  const channels = (hex: string) => {
    const digits = hex.slice(1);
    const full =
      digits.length === 3 ? digits.replace(/./gu, (digit) => `${digit}${digit}`) : digits;

    return [0, 2, 4].map((at) => Number.parseInt(full.slice(at, at + 2), 16) / 255);
  };

  const luminance = (rgb: ReadonlyArray<number>) => {
    const [red, green, blue] = rgb.map((channel) =>
      channel <= SRGB_KNEE ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };

  const contrast = (left: number, right: number) =>
    (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);

  const HUE_TURN_OFFSETS = [0, 2, 4];

  const toHsl = (rgb: ReadonlyArray<number>): Hsl => {
    const [red, green, blue] = rgb;
    const high = Math.max(red, green, blue);
    const low = Math.min(red, green, blue);
    const chroma = high - low;
    const lightness = (high + low) / 2;

    if (chroma === 0) return { hue: 0, saturation: 0, lightness };

    const at = rgb.indexOf(high);
    const [ahead, behind] = [
      [green, blue],
      [blue, red],
      [red, green],
    ][at];

    return {
      hue: (((ahead - behind) / chroma + HUE_TURN_OFFSETS[at] + HUE_TURNS) % HUE_TURNS) / HUE_TURNS,
      saturation: chroma / (1 - Math.abs(2 * lightness - 1)),
      lightness,
    };
  };

  const toHex = ({ hue, saturation, lightness }: Hsl) => {
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const sector = hue * HUE_TURNS;
    const second = chroma * (1 - Math.abs((sector % 2) - 1));
    const base = lightness - chroma / 2;
    const rotated = [
      [chroma, second, 0],
      [second, chroma, 0],
      [0, chroma, second],
      [0, second, chroma],
      [second, 0, chroma],
      [chroma, 0, second],
    ][Math.min(HUE_TURNS - 1, Math.floor(sector))];

    return `#${rotated
      .map((channel) =>
        Math.round(Math.min(1, Math.max(0, channel + base)) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  };

  export const readableStateColor = (color: string, surface: string) => {
    const surfaceLuminance = luminance(channels(surface));

    if (contrast(luminance(channels(color)), surfaceLuminance) >= MIN_CONTRAST) return color;

    const hsl = toHsl(channels(color));
    const target = surfaceLuminance > 0.5 ? 0 : 1;
    const ladder = Array.makeBy(CLAMP_STEPS, (step) =>
      toHex({
        ...hsl,
        lightness: hsl.lightness + ((target - hsl.lightness) * (step + 1)) / CLAMP_STEPS,
      }),
    );

    return Option.getOrElse(
      Array.findFirst(
        ladder,
        (candidate) => contrast(luminance(channels(candidate)), surfaceLuminance) >= MIN_CONTRAST,
      ),
      () => toHex({ ...hsl, lightness: target }),
    );
  };

  const RING_RADIUS = 6;
  const RING_STROKE = 1.5;
  const BACKLOG_DASHES = 12;
  const BACKLOG_DASH = 1.4;
  const BACKLOG_DASH_ARRAY = `${BACKLOG_DASH} ${(
    (2 * Math.PI * RING_RADIUS) / BACKLOG_DASHES - BACKLOG_DASH
  ).toFixed(3)}`;
  const STARTED_WEDGE = "M7 7V3.5A3.5 3.5 0 0 1 7 10.5Z";
  const COMPLETED_CHECK = "M3.5 7.5 5.5 9.5 10.5 4.5";
  const CANCELED_CROSS = "M4.5 4.5 9.5 9.5M9.5 4.5 4.5 9.5";
  const TRIAGE_ARROWS = "M8.1 9.6V8H5.9v1.6L2.2 7l3.7-2.6V6h2.2V4.4L11.8 7Z";
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    stateType: string | null;
    color?: string | null;
    class?: string;
  }

  const { stateType, color = null, class: className }: Props = $props();

  const maskId = $props.id();

  const glyph = $derived(linearStateGlyph(stateType));
  const knockout = $derived(glyph === "check" || glyph === "cross" || glyph === "triage");
  const onLight = $derived(color === null ? "currentColor" : readableStateColor(color, CARD_LIGHT));
  const onDark = $derived(color === null ? "currentColor" : readableStateColor(color, CARD_DARK));
</script>

{#if glyph !== null}
  <svg
    class={cn("size-3.5 shrink-0", className)}
    style="--linear-state-light:{onLight};--linear-state-dark:{onDark}"
    viewBox="0 0 14 14"
    fill="none"
    aria-hidden="true"
    data-glyph={glyph}
  >
    {#if knockout}
      <mask id={maskId}>
        <rect width="14" height="14" fill="white" />

        {#if glyph === "triage"}
          <path d={TRIAGE_ARROWS} fill="black" />
        {:else}
          <path
            d={glyph === "check" ? COMPLETED_CHECK : CANCELED_CROSS}
            stroke="black"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        {/if}
      </mask>

      <circle cx="7" cy="7" r="7" fill="currentColor" mask="url(#{maskId})" />
    {:else}
      <circle
        cx="7"
        cy="7"
        r={RING_RADIUS}
        stroke="currentColor"
        stroke-width={RING_STROKE}
        stroke-dasharray={glyph === "dashedRing" ? BACKLOG_DASH_ARRAY : null}
      />

      {#if glyph === "wedge"}
        <path d={STARTED_WEDGE} fill="currentColor" />
      {/if}
    {/if}
  </svg>
{/if}

<style>
  svg {
    color: var(--linear-state-light);
  }

  :global(.dark) svg {
    color: var(--linear-state-dark);
  }
</style>
