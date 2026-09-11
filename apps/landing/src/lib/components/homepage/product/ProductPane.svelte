<script lang="ts">
  import type { Snippet } from "svelte";
  import type { DemoState } from "./types";
  import { onMount, tick, untrack } from "svelte";
  import { visiblePanePosition } from "./pane-position";
  import { paneTravelProgress } from "./pane-travel";

  interface Props {
    state: DemoState;
    compact?: boolean;
    active?: boolean;
    children: Snippet;
  }

  const { state: demoState, compact = false, active = false, children }: Props = $props();

  let viewport = $state<HTMLDivElement>();
  let documentNode = $state<HTMLDivElement>();
  let anchors = $state<Record<string, { top: number; height: number }>>({});
  let maximum = $state(0);
  let viewportHeight = $state(600);
  let offset = $state(0);
  const measurement = { schedule: () => {}, measure: () => {} };
  const navigation = { key: "", start: 0, travel: 0, startAt: 0, timed: false };

  $effect(() => {
    if (demoState.elapsedMs === 0) {
      navigation.key = "";
      navigation.start = 0;
      navigation.travel = 0;
      navigation.startAt = 0;
      navigation.timed = false;
      offset = 0;
      return;
    }

    const { pane } = demoState;
    const key = `${pane.from}:${pane.target}:${pane.fromPosition}:${pane.position}:${pane.centre ? "centre" : "edge"}`;
    if (navigation.key !== key || pane.travel < navigation.travel) {
      navigation.start = untrack(() => offset);
      navigation.key = key;
      navigation.startAt = demoState.elapsedMs;
      navigation.timed = pane.travel < 1;
    }
    navigation.travel = pane.travel;
    const target = anchors[pane.target];
    if (!target) navigation.startAt = demoState.elapsedMs;
    const to = target
      ? visiblePanePosition({
          ...target,
          current: navigation.start,
          viewport: viewportHeight,
          maximum,
          padding: Math.max(12, pane.position),
          centre: pane.centre ?? false,
        })
      : navigation.start;
    const progress = navigation.timed
      ? paneTravelProgress({
          distancePx: to - navigation.start,
          elapsedMs: demoState.elapsedMs,
          startAt: navigation.startAt,
          travel: pane.travel,
        })
      : pane.travel;

    offset = navigation.start + (to - navigation.start) * progress;
  });

  onMount(() => {
    const content = documentNode;
    const windowNode = viewport;
    if (!(content && windowNode)) return;

    const runtime = { frame: 0, disposed: false, nodes: [] as HTMLElement[] };
    const schedule = () => {
      if (runtime.frame || runtime.disposed) return;
      runtime.frame = requestAnimationFrame(() => {
        runtime.frame = 0;
        if (!runtime.disposed) measure();
      });
    };
    const refreshNodes = () => {
      runtime.nodes = [...content.querySelectorAll<HTMLElement>("[data-demo]")];
    };
    const layoutTop = (node: HTMLElement): number => {
      const parent = node.offsetParent as HTMLElement | null;
      if (!parent || parent === content) return node.offsetTop;
      if (!content.contains(parent)) return 0;
      return node.offsetTop + layoutTop(parent);
    };
    const measure = () => {
      if (!runtime.nodes.length) refreshNodes();
      anchors = Object.fromEntries(
        runtime.nodes.map((node) => [
          node.dataset.demo,
          { top: Math.round(layoutTop(node) * 64) / 64, height: node.offsetHeight },
        ]),
      );
      viewportHeight = windowNode.clientHeight;
      maximum = Math.max(0, content.scrollHeight - viewportHeight);
    };
    const contentResizeObserver = new ResizeObserver(measure);
    const structure = new MutationObserver(() => {
      runtime.nodes = [];
      schedule();
    });

    contentResizeObserver.observe(content);
    contentResizeObserver.observe(windowNode);
    structure.observe(content, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-demo"],
    });
    measurement.schedule = schedule;
    measurement.measure = measure;
    measure();
    return () => {
      runtime.disposed = true;
      cancelAnimationFrame(runtime.frame);
      contentResizeObserver.disconnect();
      structure.disconnect();
      measurement.schedule = () => {};
      measurement.measure = () => {};
    };
  });

  $effect(() => {
    compact;
    active;
    measurement.schedule();
  });

  $effect(() => {
    demoState.pane.target;
    demoState.view;
    if (!active) return;

    const pending = { disposed: false };
    void tick().then(() => {
      if (!pending.disposed) measurement.measure();
    });

    return () => {
      pending.disposed = true;
    };
  });
</script>

<div class="product-pane-viewport" bind:this={viewport}>
  <div
    class="product-pane-document"
    bind:this={documentNode}
    style:position="relative"
    style:transform={`translate3d(0, ${-offset}px, 0)`}
  >
    {@render children()}
  </div>
</div>
