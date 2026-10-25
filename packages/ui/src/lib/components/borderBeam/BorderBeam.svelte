<script module lang="ts">
  import type { BorderBeamColorVariant } from "#lib/components/borderBeam/vendor/types.js";

  /** Circular mean hue of each palette's border colors, which `anchorHue` rotates onto. */
  const PALETTE_CENTER_HUE: Record<BorderBeamColorVariant, number> = {
    colorful: 252,
    mono: 0,
    ocean: 237,
    sunset: 20,
  };
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { BorderBeamProps } from "#lib/components/borderBeam/types.js";
  import { untrack } from "svelte";
  import { primePulse } from "#lib/components/borderBeam/primePulse.js";
  import { registerPulseInstance } from "#lib/components/borderBeam/vendor/pulseDriver.js";
  import {
    generateBeamCSS,
    getPulseDriverConfig,
    sizePresets,
    sizeThemePresets,
  } from "#lib/components/borderBeam/vendor/styles.js";

  const DEFAULT_BRIGHTNESS = 1.3;
  const DEFAULT_DURATION_SECONDS = 2.3;
  const DEFAULT_HUE_RANGE_DEGREES = 30;
  const VISIBILITY_ROOT_MARGIN = "256px";

  const {
    children,
    size = "pulse-inner",
    colorVariant = "colorful",
    theme = "dark",
    staticColors = false,
    duration = DEFAULT_DURATION_SECONDS,
    active = true,
    borderRadius,
    brightness,
    saturation,
    anchorHue,
    hueRange = DEFAULT_HUE_RANGE_DEGREES,
    strength = 1,
    class: className,
    onActivate,
    onDeactivate,
  }: BorderBeamProps = $props();

  const instanceId = $props.id();
  const id = instanceId.replaceAll(/[^\w-]/g, "-");
  const sizeConfig = $derived(sizePresets[size]);

  let root = $state<HTMLDivElement | null>(null);
  // svelte-ignore state_referenced_locally
  let isActive = $state(active);
  let isFading = $state(false);
  let isVisible = $state(true);
  let detectedRadius = $state<number | null>(null);
  let systemTheme = $state<"dark" | "light">("dark");

  const resolvedTheme = $derived(theme === "auto" ? systemTheme : theme);
  const themeConfig = $derived(sizeThemePresets[size][resolvedTheme]);
  const staticColorsToUse = $derived(colorVariant === "mono" || staticColors);
  const painting = $derived(isActive || isFading);

  const beamCss = $derived(
    generateBeamCSS({
      id,
      borderRadius: borderRadius ?? detectedRadius ?? sizeConfig.borderRadius,
      borderWidth: sizeConfig.borderWidth,
      duration,
      strokeOpacity: themeConfig.strokeOpacity,
      innerOpacity: themeConfig.innerOpacity,
      bloomOpacity: themeConfig.bloomOpacity,
      innerShadow: themeConfig.innerShadow,
      size,
      colorVariant,
      staticColors: staticColorsToUse,
      brightness: brightness ?? themeConfig.brightness ?? DEFAULT_BRIGHTNESS,
      saturation: saturation ?? themeConfig.saturation,
      hueRange,
      theme: resolvedTheme,
      hairlineOpacity: themeConfig.hairlineOpacity,
    }),
  );

  const hueBase = $derived(
    anchorHue === undefined ? undefined : anchorHue - PALETTE_CENTER_HUE[colorVariant],
  );

  const driverConfig = $derived.by(() => {
    const config = getPulseDriverConfig(
      size,
      resolvedTheme,
      duration,
      hueRange,
      staticColorsToUse,
      id,
    );

    if (!config?.hue || anchorHue === undefined) return config;

    return { ...config, hue: { ...config.hue, range: hueRange, continuous: false } };
  });

  const beamStrength = $derived(Math.min(1, Math.max(0, strength)));

  const injectStylesheet =
    (css: string): Attachment<HTMLElement> =>
    () => {
      const style = document.createElement("style");
      style.textContent = css;
      document.head.append(style);

      return () => style.remove();
    };

  $effect(() => {
    if (theme !== "auto") return;

    const query = window.matchMedia?.("(prefers-color-scheme: dark)");

    if (!query) return;

    systemTheme = query.matches ? "dark" : "light";

    const handleChange = (event: MediaQueryListEvent) => {
      systemTheme = event.matches ? "dark" : "light";
    };

    query.addEventListener("change", handleChange);

    return () => query.removeEventListener("change", handleChange);
  });

  $effect(() => {
    const element = root;

    if (borderRadius !== undefined || !element) return;

    const detect = () => {
      const child = element.firstElementChild;

      if (!(child instanceof HTMLElement)) return;

      const radius = Number.parseFloat(getComputedStyle(child).borderTopLeftRadius);

      if (Number.isFinite(radius) && radius > 0) detectedRadius = radius;
    };

    detect();
    const observer = new MutationObserver(detect);
    observer.observe(element, { childList: true });

    return () => observer.disconnect();
  });

  $effect(() => {
    const element = root;

    if (!element || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) isVisible = entry.isIntersecting;
      },
      { rootMargin: VISIBILITY_ROOT_MARGIN },
    );

    observer.observe(element);

    return () => observer.disconnect();
  });

  $effect(() => {
    const wanted = active;

    untrack(() => {
      if (isFading) return;
      if (wanted && !isActive) isActive = true;
      if (!wanted && isActive) isFading = true;
    });
  });

  $effect(() => {
    const element = root;
    const config = driverConfig;

    if (!(element && config && painting)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    primePulse(element, config, performance.now() / 1000);
  });

  $effect(() => {
    const element = root;
    const config = driverConfig;

    if (!(element && config && painting && isVisible)) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    primePulse(element, config, performance.now() / 1000);

    return registerPulseInstance(element, config);
  });

  const handleAnimationEnd = ({ animationName }: AnimationEvent) => {
    if (animationName.includes("fade-out")) {
      isActive = false;
      isFading = false;
      onDeactivate?.();
      return;
    }

    if (animationName.includes("fade-in")) onActivate?.();
  };
</script>

<div
  bind:this={root}
  data-beam={id}
  data-active={isActive && !isFading ? "" : undefined}
  data-fading={isFading ? "" : undefined}
  data-paused={isActive && !isFading && !isVisible ? "" : undefined}
  class={className}
  style:--beam-strength={beamStrength}
  style:--beam-hue-base={hueBase === undefined ? undefined : `${hueBase}deg`}
  onanimationend={handleAnimationEnd}
  {@attach injectStylesheet(beamCss)}
>
  {@render children()}
  <div data-beam-bloom></div>
</div>
