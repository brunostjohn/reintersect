<script lang="ts" module>
  import type { HTMLAttributes } from "svelte/elements";
  import type { FacehashDetail } from "./detail";

  export type Intensity3D = "none" | "subtle" | "medium" | "dramatic";
  export type Variant = "gradient" | "solid";

  export interface FacehashProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
    /**
     * Initials to display.
     */
    initials: string;

    /**
     * Unique identifier for the facehash.
     * Same id always produces the same face.
     */
    id: string;

    /**
     * Size in pixels or CSS units.
     * @default 40
     */
    size?: number | string;

    /**
     * Background style.
     * - "gradient": Adds gradient overlay (default)
     * - "solid": Plain background color
     * @default "gradient"
     */
    variant?: Variant;

    /**
     * Tilt intensity. The whole face plane is projected through the pose as a
     * single SVG-native affine so it stays paintable at any scroll depth.
     * @default "dramatic"
     */
    intensity3d?: Intensity3D;

    /**
     * Hex color array for inline styles.
     * Use this OR colorClasses, not both.
     */
    colors?: string[];

    /**
     * Tailwind class array for background colors.
     * Example: ["bg-pink-500 dark:bg-pink-600", "bg-blue-500 dark:bg-blue-600"]
     * Use this OR colors, not both.
     */
    colorClasses?: string[];

    /**
     * Custom gradient overlay class (Tailwind).
     * When provided, replaces the default pure CSS gradient.
     * Only used when variant="gradient".
     */
    gradientOverlayClass?: string;

    detail?: FacehashDetail;
  }
</script>

<script lang="ts">
  import { DEFAULT_COLORS } from "./core/colors";
  import { stringHash } from "./core/hash";
  import { useFacehashDetail } from "./detail";
  import { FACE_VIEWBOXES, FACES } from "./faces/index";

  const UNITS_PER_PX = 2.5;

  const INTENSITY_PRESETS = {
    none: { rotateRange: 0, translateZ: 0, perspective: 1 },
    subtle: { rotateRange: 5, translateZ: 4 * UNITS_PER_PX, perspective: 800 * UNITS_PER_PX },
    medium: { rotateRange: 10, translateZ: 8 * UNITS_PER_PX, perspective: 500 * UNITS_PER_PX },
    dramatic: { rotateRange: 15, translateZ: 12 * UNITS_PER_PX, perspective: 300 * UNITS_PER_PX },
  } as const;

  const SPHERE_POSITIONS = [
    { x: -1, y: 1 },
    { x: 1, y: 1 },
    { x: 1, y: 0 },
    { x: 0, y: 1 },
    { x: -1, y: 0 },
    { x: 0, y: 0 },
    { x: 0, y: -1 },
    { x: -1, y: -1 },
    { x: 1, y: -1 },
  ] as const;

  const RADIANS = Math.PI / 180;
  const FACE_WIDTH = 60;
  const INITIALS_GAP = 8;
  const INITIALS_EM = 26;
  const INITIALS_BOX = 40;
  const INITIALS_ASCENT = 21.75;
  const CALIBRATED_FACE_Y_TRIM = [-0.96, -0.72, -0.48, -1.2] as const;
  const CALIBRATED_BASELINE_TRIM = [-2.16, -2.64, -0.72, -1.68] as const;
  const CALIBRATED_FACE_WEIGHT = [0.104, 0.0, 0.0] as const;
  const CALIBRATED_TEXT_WEIGHT = [0.19, 0.036, 0.0] as const;
  const CALIBRATED_SOFT_BASE = 0.32;
  const CALIBRATED_SOFT_TILT = 1.4;

  let {
    initials,
    id,
    size = 40,
    variant = "gradient",
    intensity3d = "dramatic",
    colors,
    colorClasses,
    gradientOverlayClass,
    detail,
    class: className,
    style,
    ...restProps
  }: FacehashProps = $props();

  let resolvedColors = $derived(colors && colors.length > 0 ? colors : [...DEFAULT_COLORS]);

  let faceData = $derived.by(() => {
    const hash = stringHash(id);
    const faceIndex = hash % FACES.length;
    const colorsLength = colorClasses?.length ?? resolvedColors.length;
    const _colorIndex = hash % colorsLength;
    const positionIndex = hash % SPHERE_POSITIONS.length;
    const position = SPHERE_POSITIONS[positionIndex] ?? { x: 0, y: 0 };
    const viewBox = FACE_VIEWBOXES[faceIndex] ?? FACE_VIEWBOXES[0];

    return {
      FaceComponent: FACES[faceIndex] ?? FACES[0],
      faceIndex,
      viewBox,
      colorIndex: _colorIndex,
      rotation: position,
    };
  });

  let preset = $derived(INTENSITY_PRESETS[intensity3d]);

  const contextDetail = useFacehashDetail();
  let light = $derived((detail ?? contextDetail) === "light");

  let layout = $derived.by(() => {
    const faceHeight = (FACE_WIDTH * faceData.viewBox.height) / faceData.viewBox.width;
    const blockHeight = initials ? faceHeight + INITIALS_GAP + INITIALS_EM : faceHeight;
    const blockTop = (100 - blockHeight) / 2;

    return {
      faceHeight,
      faceY: blockTop + (CALIBRATED_FACE_Y_TRIM[faceData.faceIndex] ?? 0),
      textBaseline:
        blockTop +
        faceHeight +
        INITIALS_GAP +
        INITIALS_ASCENT +
        (CALIBRATED_BASELINE_TRIM[faceData.faceIndex] ?? 0),
    };
  });

  const TILE_GRID = 3;
  const TILE_SPAN = 76;
  const TILE_ORIGIN = (100 - TILE_SPAN) / 2;
  const TILE_OVERLAP = 0.35;

  let tiles = $derived.by(() => {
    if (intensity3d === "none") {
      return [{ clip: null, transform: undefined }];
    }

    const rotateX = faceData.rotation.x * preset.rotateRange * RADIANS;
    const rotateY = faceData.rotation.y * preset.rotateRange * RADIANS;
    const cosX = Math.cos(rotateX);
    const sinX = Math.sin(rotateX);
    const cosY = Math.cos(rotateY);
    const sinY = Math.sin(rotateY);

    const project = (x: number, y: number) => {
      const rotatedX = cosY * x + sinY * preset.translateZ;
      const depthY = -sinY * x + cosY * preset.translateZ;
      const rotatedY = cosX * y - sinX * depthY;
      const depth = sinX * y + cosX * depthY;
      const w = 1 - depth / preset.perspective;
      return [rotatedX / w, rotatedY / w];
    };

    const linearizedAt = (centerU: number, centerV: number) => {
      const [px, py] = project(centerU, centerV);
      const [xx, xy] = project(centerU + 1, centerV);
      const [yx, yy] = project(centerU, centerV + 1);
      const a = xx - px;
      const b = xy - py;
      const c = yx - px;
      const d = yy - py;
      const e = px - (a * centerU + c * centerV);
      const f = py - (b * centerU + d * centerV);

      return `translate(50 50) matrix(${a.toFixed(5)} ${b.toFixed(5)} ${c.toFixed(5)} ${d.toFixed(5)} ${e.toFixed(4)} ${f.toFixed(4)}) translate(-50 -50)`;
    };

    if (light) {
      return [{ clip: null, transform: linearizedAt(0, 0) }];
    }

    const step = TILE_SPAN / TILE_GRID;
    const out = [];
    for (let row = 0; row < TILE_GRID; row++) {
      for (let col = 0; col < TILE_GRID; col++) {
        const clipX = TILE_ORIGIN + col * step;
        const clipY = TILE_ORIGIN + row * step;

        out.push({
          clip: {
            x: clipX - TILE_OVERLAP,
            y: clipY - TILE_OVERLAP,
            size: step + TILE_OVERLAP * 2,
          },
          transform: linearizedAt(clipX + step / 2 - 50, clipY + step / 2 - 50),
        });
      }
    }
    return out;
  });

  let weight = $derived.by(() => {
    const tiltClass =
      intensity3d === "none" ? 0 : Math.abs(faceData.rotation.x) + Math.abs(faceData.rotation.y);
    const faceOuter = CALIBRATED_FACE_WEIGHT[tiltClass] ?? 0;
    return {
      face: (faceOuter * faceData.viewBox.width) / FACE_WIDTH,
      text: CALIBRATED_TEXT_WEIGHT[tiltClass] ?? 0,
      softX:
        intensity3d === "none" || light
          ? 0
          : CALIBRATED_SOFT_BASE +
            CALIBRATED_SOFT_TILT *
              Math.abs(Math.sin(faceData.rotation.y * preset.rotateRange * RADIANS)),
      softY:
        intensity3d === "none" || light
          ? 0
          : CALIBRATED_SOFT_BASE +
            CALIBRATED_SOFT_TILT *
              Math.abs(Math.sin(faceData.rotation.x * preset.rotateRange * RADIANS)),
    };
  });

  const uid = $props.id();
  const clipIdBase = `fh-tile-${uid}`;

  let sizeValue = $derived(typeof size === "number" ? `${size}px` : size);

  let bgColorClass = $derived(colorClasses?.[faceData.colorIndex]);
  let bgColorHex = $derived(colorClasses ? undefined : resolvedColors[faceData.colorIndex]);

  let initialsStyle = $derived(
    [
      "font-family: monospace",
      "font-weight: bold",
      `font-size: ${INITIALS_EM}px`,
      "line-height: normal",
      "text-align: center",
      "white-space: nowrap",
      "color: currentColor",
      "text-box: trim-end cap alphabetic",
      weight.text ? `-webkit-text-stroke: ${weight.text}px currentColor` : "",
      "stroke-linejoin: round",
    ]
      .filter(Boolean)
      .join("; "),
  );

  let combinedClass = $derived([bgColorClass, className].filter(Boolean).join(" "));
</script>

<span
  class={combinedClass || undefined}
  data-facehash=""
  style:width={sizeValue}
  style:height={sizeValue}
  style:position="relative"
  style:display="flex"
  style:align-items="center"
  style:justify-content="center"
  style:overflow="hidden"
  style:background-color={bgColorHex && !bgColorClass ? bgColorHex : undefined}
  {style}
  {...restProps}
>
  <!-- Gradient overlay -->
  {#if variant === 'gradient'}
    <span
      class={gradientOverlayClass}
      data-facehash-gradient=""
      style:position="absolute"
      style:inset="0"
      style:pointer-events="none"
      style:z-index="1"
      style:background={gradientOverlayClass
				? undefined
				: 'radial-gradient(ellipse 100% 100% at 50% 50%, rgba(255,255,255,0.15) 0%, transparent 60%)'}
    ></span>
  {/if}

  <!-- Face plane -->
  <svg
    data-facehash-face=""
    viewBox="0 0 100 100"
    xmlns="http://www.w3.org/2000/svg"
    style:position="absolute"
    style:inset="0"
    style:width="100%"
    style:height="100%"
    style:z-index="2"
    style:color="#000000"
    style:pointer-events="none"
    style:user-select="none"
    aria-hidden="true"
  >
    {#snippet facePlane()}
      <faceData.FaceComponent
        x={(100 - FACE_WIDTH) / 2}
        y={layout.faceY}
        width={FACE_WIDTH}
        height={layout.faceHeight}
        weight={weight.face}
      />
      {#if initials}
        <text
          data-facehash-initial=""
          data-facehash-initial-svg=""
          x="50"
          y={layout.textBaseline}
          text-anchor="middle"
          font-family="monospace"
          font-weight="bold"
          font-size={INITIALS_EM}
          fill="currentColor"
          stroke={weight.text ? "currentColor" : undefined}
          stroke-width={weight.text || undefined}
          stroke-linejoin="round"
        >
          {initials}
        </text>
        <foreignObject
          data-facehash-initial=""
          data-facehash-initial-html=""
          x="0"
          y={layout.textBaseline - INITIALS_BOX}
          width="100"
          height={INITIALS_BOX}
          style:overflow="visible"
        >
          <span
            style:height="100%"
            style:display="flex"
            style:flex-direction="column"
            style:justify-content="flex-end"
          >
            <span style={initialsStyle}>{initials}</span>
          </span>
        </foreignObject>
      {/if}
    {/snippet}
    {#if weight.softX > 0 || weight.softY > 0}
      <filter id={`${clipIdBase}-soft`} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation={`${weight.softX} ${weight.softY}`} />
      </filter>
    {/if}
    <g filter={weight.softX > 0 || weight.softY > 0 ? `url(#${clipIdBase}-soft)` : undefined}>
      {#each tiles as tile, tileIndex (tileIndex)}
        {#if tile.clip}
          <clipPath id={`${clipIdBase}-${tileIndex}`}>
            <rect x={tile.clip.x} y={tile.clip.y} width={tile.clip.size} height={tile.clip.size} />
          </clipPath>
        {/if}
        <g
          transform={tile.transform}
          clip-path={tile.clip ? `url(#${clipIdBase}-${tileIndex})` : undefined}
        >
          {@render facePlane()}
        </g>
      {/each}
    </g>
  </svg>
</span>

<style>
  @supports (text-box: trim-end cap alphabetic) {
    [data-facehash-initial-svg] {
      display: none;
    }
  }

  @supports not (text-box: trim-end cap alphabetic) {
    [data-facehash-initial-html] {
      display: none;
    }
  }
</style>
