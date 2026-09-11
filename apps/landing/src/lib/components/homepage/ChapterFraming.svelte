<script lang="ts">
  import type { Snippet } from "svelte";
  import type { DemoState } from "$lib/components/homepage/product/types";
  import { tick, untrack } from "svelte";
  import {
    cameraLayout,
    cameraTargetBoxes,
    focusedCamera,
    framedZoom,
    framesTarget,
    framesWithoutChrome,
    interpolateCamera,
  } from "./camera-geometry";

  interface Props {
    state: DemoState;
    width: number;
    height: number;
    compact: boolean;
    visible: boolean;
    reducedMotion: boolean;
    children: Snippet;
  }

  const {
    state: demoState,
    width,
    height,
    compact,
    visible,
    reducedMotion,
    children,
  }: Props = $props();
  let cameraNode = $state<HTMLDivElement>();
  const initialCamera = cameraLayout({
    width: 0,
    height: 0,
    compact: false,
    content: 0,
    dialog: 0,
  });
  let cameraPlan = $state({ key: "", dimensions: "", from: initialCamera, to: initialCamera });
  let aperture = $state({ x: 0, y: 0, width: 0, height: 0 });
  let measuredKey = $state("");
  const dimensions = $derived(`${width}:${height}:${compact}`);
  const focusKey = $derived(demoState.focus.key);
  const focusReady = $derived(demoState.focus.ready);
  const reset = $derived(demoState.elapsedMs === 0 || reducedMotion);
  const overview = $derived(cameraLayout({ width, height, compact, content: 0, dialog: 0 }));
  const frame = $derived.by(() => {
    if (reset || cameraPlan.dimensions !== dimensions || !cameraPlan.key) return overview;
    if (cameraPlan.key !== focusKey) return cameraPlan.to;

    return interpolateCamera({
      from: cameraPlan.from,
      to: cameraPlan.to,
      progress: demoState.focus.cameraProgress,
    });
  });
  const opacity = $derived(
    reducedMotion ||
      demoState.citation ||
      !demoState.focus.spotlight ||
      measuredKey !== demoState.focus.key
      ? 0
      : demoState.focus.opacity,
  );

  $effect(() => {
    const node = cameraNode;
    const key = focusKey;
    const ready = focusReady;
    const currentDimensions = dimensions;
    if (!(node && visible && width && height)) return;

    if (reset) {
      cameraPlan = { key: "", dimensions: currentDimensions, from: overview, to: overview };
      measuredKey = "";
    }
    if (reset || !key || !ready) return;
    const prepared = untrack(() => cameraPlan);
    if (prepared.key === key && prepared.dimensions === currentDimensions) return;

    const pending = { disposed: false };
    void tick().then(() => {
      if (pending.disposed) return;

      const current = untrack(() => frame);
      const focus = untrack(() => demoState.focus);
      const target = node.querySelector<HTMLElement>(`[data-demo="${focus.target}"]`);
      const showingDialog = demoState.view === "compose";
      const base = cameraLayout({
        width,
        height,
        compact,
        content: Number(
          !showingDialog && ["conversation", "source", "agent"].includes(demoState.view),
        ),
        dialog: Number(showingDialog),
      });
      if (!target) {
        cameraPlan = { key, dimensions: currentDimensions, from: current, to: base };
        measuredKey = "";
        return;
      }

      const cameraRect = node.getBoundingClientRect();
      const chromeSelector =
        demoState.view === "source" ? ".product-source-navigation" : ".demo-github-navigation";
      const chrome = node.querySelector<HTMLElement>(chromeSelector)?.getBoundingClientRect();
      const { box, framingBox } = cameraTargetBoxes({
        camera: cameraRect,
        target: target.getBoundingClientRect(),
        chrome: framesWithoutChrome(focus.target) ? undefined : chrome,
        scale: cameraRect.width / node.clientWidth,
      });
      const focusBase =
        demoState.view === "github"
          ? cameraLayout({ width, height, compact, content: 1, dialog: 0 })
          : base;
      const destination = framesTarget(focus.target)
        ? focusedCamera({
            camera: focusBase,
            target: framingBox,
            width,
            height,
            compact,
            zoom: framedZoom(focus.target, compact),
          })
        : base;
      aperture = {
        x: destination.x + box.x * destination.scale - 12,
        y: destination.y + box.y * destination.scale - 12,
        width: box.width * destination.scale + 24,
        height: box.height * destination.scale + 24,
      };
      cameraPlan = { key, dimensions: currentDimensions, from: current, to: destination };
      measuredKey = key;
    });

    return () => {
      pending.disposed = true;
    };
  });
</script>

<div
  class="homepage-camera chapter-camera"
  bind:this={cameraNode}
  inert
  style:width={width ? `${frame.width}px` : undefined}
  style:height={height ? `${frame.height}px` : undefined}
  style:transform={width && height ? `translate3d(${frame.x}px, ${frame.y}px, 0) scale(${frame.scale})` : undefined}
>
  {@render children()}
</div>
<div
  class="chapter-spotlight"
  data-focus-target={demoState.focus.target ?? undefined}
  data-focus-ready={measuredKey === demoState.focus.key}
  aria-hidden="true"
  inert
  style:opacity={opacity}
  style:width={`${aperture.width}px`}
  style:height={`${aperture.height}px`}
  style:transform={`translate3d(${aperture.x}px, ${aperture.y}px, 0)`}
  style:box-shadow={`0 0 0 9999px rgb(0 0 0 / ${demoState.view === "agent" || demoState.view === "github" ? 0.46 : 0.38})`}
></div>
