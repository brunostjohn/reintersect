<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CameraCue } from "$lib/components/scenes/types";
  import type {
    CameraPlan,
    CameraReport,
    CameraRequest,
    CameraView,
    FindMeasurement,
  } from "./types";
  import { tick, untrack } from "svelte";
  import {
    CANVAS_HEIGHT,
    CANVAS_WIDTH,
    canvasBox,
    framedCamera,
    interpolateCamera,
    overviewCamera,
    projectCenterX,
  } from "./camera";
  import { resolveDemoTarget } from "./cursor-target";
  import { cameraEase } from "./timeline";

  interface Props {
    cue: CameraCue;
    find: string | null;
    compact: boolean;
    width: number;
    height: number;
    desktopHeight?: number;
    snap: number;
    elapsedMs: number;
    reducedMotion: boolean;
    children: Snippet;
    onReport?: (report: CameraReport) => void;
  }

  const {
    cue,
    find,
    compact,
    width,
    height,
    desktopHeight = CANVAS_HEIGHT,
    snap,
    elapsedMs,
    reducedMotion,
    children,
    onReport,
  }: Props = $props();

  let node = $state<HTMLDivElement>();
  let canvasHeight = $state(0);
  let plan = $state.raw<CameraPlan | null>(null);
  let measuredFind = $state.raw<FindMeasurement | null>(null);

  const active = $derived(compact && cue.compact ? cue.compact : cue);
  const cueTarget = $derived(
    compact && active.compactTarget !== undefined ? active.compactTarget : active.target,
  );
  const cueKey = $derived(`${active.key}|${cueTarget}|${active.zoom}`);
  const cueZoom = $derived(active.zoom);
  const cueAlign = $derived(active.align);
  const cueMargin = $derived(active.margin);
  const cueProgress = $derived(active.progress);
  const viewport = $derived({
    width,
    height,
    compact,
    canvasWidth: compact ? width : CANVAS_WIDTH,
    canvasHeight: compact ? Math.max(canvasHeight, height) : desktopHeight,
  });
  const signature = $derived(`${width}:${height}:${compact}`);
  const extent = $derived(viewport.canvasHeight);
  const measurable = $derived(Boolean(node) && width > 0 && height > 0);
  const overview = $derived(overviewCamera(viewport));
  const livePlan = $derived(
    plan && plan.signature === signature && plan.snap === snap ? plan : null,
  );
  const travel = $derived(reducedMotion ? 1 : cameraEase(cueProgress));
  const planned = $derived.by(() => {
    if (!livePlan) return overview;
    if (livePlan.key !== cueKey) return livePlan.to;

    return interpolateCamera({ from: livePlan.from, to: livePlan.to, progress: travel });
  });
  const endAnchored = $derived(compact && (livePlan === null || livePlan.anchor === "end"));
  const endOffset = $derived.by(() => {
    if (!livePlan) return 0;
    if (livePlan.key !== cueKey) return livePlan.toEnd;

    return livePlan.fromEnd + (livePlan.toEnd - livePlan.fromEnd) * travel;
  });
  const view = $derived(endAnchored ? { ...planned, y: endOffset + height - extent } : planned);
  const viewY = $derived(
    endAnchored ? `calc(${height}px - 100% + ${endOffset}px)` : `${planned.y}px`,
  );
  const findX = $derived(
    measuredFind &&
      measuredFind.target === find &&
      measuredFind.signature === `${signature}:${extent}`
      ? projectCenterX({ view, box: measuredFind.box, width })
      : null,
  );

  const measureBox = (target: string) => {
    const camera = node;
    const found = camera ? resolveDemoTarget(camera, target) : undefined;
    if (!(camera && found)) return null;

    return canvasBox({
      camera: camera.getBoundingClientRect(),
      target: found.rect,
      layoutWidth: camera.offsetWidth,
    });
  };

  const planFor = ({ key, target, zoom, align, margin }: CameraRequest): CameraPlan => {
    const previous = untrack(() => plan);
    const base = untrack(() => overview);
    const currentSignature = untrack(() => signature);
    const continuing =
      previous !== null &&
      previous.key === key &&
      previous.signature === currentSignature &&
      previous.snap === snap;
    const snapping =
      reducedMotion ||
      previous === null ||
      previous.snap !== snap ||
      previous.signature !== currentSignature;
    const currentExtent = untrack(() =>
      compact && node ? Math.max(node.offsetHeight, height) : extent,
    );
    const endOf = (camera: CameraView) => camera.y - untrack(() => height) + currentExtent;
    const pinned = compact && continuing && previous.anchor === "end";
    const shown = untrack(() => view);
    const shownEnd = untrack(() => (endAnchored ? endOffset : endOf(shown)));
    const from = continuing
      ? previous.from
      : { ...shown, y: shownEnd + untrack(() => height) - currentExtent };
    const fromEnd = continuing ? previous.fromEnd : shownEnd;
    const framedFrom = pinned
      ? { ...previous.to, y: previous.toEnd + untrack(() => height) - currentExtent }
      : from;
    const settle = (to: CameraView, resolved: boolean, anchor: CameraPlan["anchor"] = "start") => ({
      key,
      signature: currentSignature,
      extent: currentExtent,
      snap,
      resolved,
      anchor,
      from: snapping ? to : from,
      to,
      fromEnd: snapping ? endOf(to) : fromEnd,
      toEnd: endOf(to),
    });
    if (target === null) return settle(base, true);

    const box = measureBox(target);
    if (!box && snapping) return settle(base, false);
    if (!box) {
      const held = { ...shown, y: shownEnd + untrack(() => height) - currentExtent };

      return {
        ...settle(held, false, previous?.anchor),
        from: held,
        fromEnd: shownEnd,
        toEnd: shownEnd,
      };
    }

    const start = snapping ? base : framedFrom;
    return settle(
      framedCamera({
        from: start,
        box,
        viewport: { ...untrack(() => viewport), canvasHeight: currentExtent },
        zoom,
        align,
        margin,
      }),
      true,
      pinned || box.y + box.height / 2 > currentExtent / 2 ? "end" : "start",
    );
  };

  $effect(() => {
    const key = cueKey;
    const target = cueTarget;
    const zoom = cueZoom;
    const align = cueAlign;
    const margin = cueMargin;
    const currentSignature = signature;
    const currentExtent = extent;
    const currentSnap = snap;
    if (!measurable) return;

    const current = untrack(() => plan);
    const same =
      current !== null &&
      current.key === key &&
      current.signature === currentSignature &&
      current.extent === currentExtent &&
      current.snap === currentSnap;
    if (same && current.resolved) return;
    if (same) elapsedMs;

    const pending = { disposed: false };
    void tick().then(() => {
      if (!pending.disposed) plan = planFor({ key, target, zoom, align, margin });
    });
    return () => {
      pending.disposed = true;
    };
  });

  $effect(() => {
    const target = find;
    const currentSignature = `${signature}:${extent}`;
    if (!(target && measurable)) return;

    const current = untrack(() => measuredFind);
    if (current && current.target === target && current.signature === currentSignature) return;
    elapsedMs;

    const pending = { disposed: false };
    void tick().then(() => {
      if (pending.disposed) return;

      const box = measureBox(target);
      if (box) measuredFind = { target, signature: currentSignature, box };
    });
    return () => {
      pending.disposed = true;
    };
  });

  $effect(() => {
    onReport?.({ view, findX });
  });
</script>

<div
  class="scene-camera"
  bind:this={node}
  bind:offsetHeight={canvasHeight}
  data-camera-target={cueTarget ?? undefined}
  data-camera-ready={plan?.key === cueKey && plan.resolved}
  style:height={compact || desktopHeight === CANVAS_HEIGHT ? undefined : `${desktopHeight}px`}
  style:--replica-canvas-height={compact || desktopHeight === CANVAS_HEIGHT
    ? undefined
    : `${desktopHeight}px`}
  style:--scene-viewport-height={compact && height > 0 ? `${height}px` : undefined}
  style:transform={measurable
    ? `translate3d(${view.x}px, ${viewY}, 0) scale(${view.scale})`
    : undefined}
>
  {@render children()}
</div>
