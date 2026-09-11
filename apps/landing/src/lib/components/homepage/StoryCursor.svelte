<script lang="ts">
  import type { DemoCursor } from "$lib/components/homepage/product/types";
  import { tick, untrack } from "svelte";
  import { measureCursorTarget } from "./cursor-target";

  interface Props {
    cursor: DemoCursor;
    active?: boolean;
    geometryRevision: number;
    stage: HTMLElement | undefined;
    compact: boolean;
    reducedMotion: boolean;
  }
  const {
    cursor,
    active = false,
    stage,
    compact,
    reducedMotion,
    geometryRevision,
  }: Props = $props();

  let position = $state({ x: 0, y: 0, opacity: 0, press: 0 });
  const runtime = {
    key: "",
    from: { x: 0, y: 0 },
    last: { x: 0, y: 0 },
    destination: { x: 0, y: 0 },
    visible: false,
    initialized: false,
    progress: 0,
  };

  $effect(() => {
    const container = stage;
    const current = cursor;
    const mobile = compact;
    geometryRevision;
    active;
    if (!container || reducedMotion) return;

    const idle = current.travel === 0 && current.opacity === 0 && !current.trackTarget;
    if (idle) {
      if (untrack(() => position.opacity) !== 0) {
        position = { ...untrack(() => position), opacity: 0, press: current.press };
      }
      return;
    }

    const identity = `${mobile}:${current.from}:${current.target}`;
    const startsTravel = runtime.key !== identity || current.travel < runtime.progress;
    const arrived =
      !(current.trackTarget || startsTravel) && runtime.progress > 0 && current.travel === 1;
    if (arrived) {
      runtime.last = runtime.destination;
      runtime.progress = current.travel;
      position = {
        ...runtime.last,
        opacity: runtime.visible ? current.opacity : 0,
        press: current.press,
      };
      return;
    }

    const key = mobile && current.target === "post" ? "post-mobile" : current.target;
    const pending = { disposed: false };
    void tick().then(() => {
      if (pending.disposed) return;

      const target = measureCursorTarget(container, key);
      if (!target) {
        position = { ...untrack(() => position), opacity: 0, press: current.press };
        return;
      }
      const to = target.point;
      if (startsTravel) {
        runtime.from = runtime.initialized ? runtime.last : target.origin;
        runtime.key = identity;
        runtime.initialized = true;
      }
      runtime.destination = to;
      runtime.visible = target.visible;
      runtime.progress = current.travel;
      runtime.last = {
        x: runtime.from.x + (to.x - runtime.from.x) * current.travel,
        y: runtime.from.y + (to.y - runtime.from.y) * current.travel,
      };
      position = {
        ...runtime.last,
        opacity: target.visible ? current.opacity : 0,
        press: current.press,
      };
    });
    return () => {
      pending.disposed = true;
    };
  });
</script>

<svg
  class="homepage-cursor"
  width={compact ? 26 : 25}
  height={compact ? 26 : 31}
  viewBox={compact ? "0 0 26 26" : "0 0 25 31"}
  fill="none"
  aria-hidden="true"
  data-cursor-target={cursor.target}
  data-cursor-press={cursor.press}
  style:transform-origin={compact ? "13px 13px" : "2px 1.5px"}
  style:opacity={reducedMotion ? 0 : position.opacity}
  style:transform={`translate3d(${position.x - (compact ? 13 : 2)}px, ${position.y - (compact ? 13 : 1.5)}px, 0) scale(${1 - .12 * position.press})`}
>
  {#if compact}
    <circle cx="13" cy="13" r="10" fill="#ffffff66" stroke="white" stroke-width="2" />
  {:else}
    <path
      d="M2 1.5V24L8.2 18.4L13.2 29L17.3 27L12.4 17L21.2 16.6L2 1.5Z"
      fill="#090909"
      stroke="white"
      stroke-width="1.3"
      stroke-linejoin="round"
    />
  {/if}
</svg>
