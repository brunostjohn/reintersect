import type { TimelineDomain, TimelineZoomLevel } from "./timelineScale";
import type { TimelineGestureTarget, TimelineZoomBy } from "./types";
import { Option } from "effect";
import { untrack } from "svelte";
import { on } from "svelte/events";
import { prefersReducedMotion } from "svelte/motion";
import { analytics } from "$lib/analytics";
import { TimelinePanner, WheelAxisLatch } from "./timelinePan";
import {
  clampDomain,
  clampSpan,
  createTimelineScale,
  domainAt,
  domainRatio,
  domainSpan,
  momentsWindow,
  panDomain,
  panOffsetPx,
  presetFor,
  presetInward,
  presetOutward,
  renderWindow,
  TIMELINE_DAY_MS,
  TIMELINE_RENDER_SPANS,
  TODAY_RATIO,
  ZOOM_SPAN_DAYS,
  zoomDomain,
  zoomSpan,
} from "./timelineScale";
import { gridLinesFor, ticksFor } from "./timelineTicks";
import {
  SafariPinch,
  TimelineZoomFrame,
  wheelZoomRatio,
  ZoomGestureSettle,
} from "./timelineZoomInput";

export const TIMELINE_PAN_VAR = "--timeline-pan";

const CLOCK_TICK_MS = 60_000;

const WHEEL_LINE_PX = 16;

const KEY_PAN_RATIO = 0.1;

const REBASE_RATIO = 0.5;

const SPAN_EPSILON_MS = 1;

interface TimelineViewportOptions {
  readonly now: () => number | undefined;
  readonly width: () => number;
  readonly laneLeft: () => number;
  readonly initialSpan: () => number;
  readonly surface: () => HTMLElement | null;
  readonly glide?: (apply: () => void) => void;
  readonly onGestureZoom?: () => void;
}

const wheelUnit = (event: WheelEvent, pagePx: number) => {
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return WHEEL_LINE_PX;
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return pagePx;

  return 1;
};

const sameDomain = (a: TimelineDomain, b: TimelineDomain) => a.start === b.start && a.end === b.end;

export class TimelineViewport implements TimelineGestureTarget {
  readonly #options: TimelineViewportOptions;
  readonly #latch = new WheelAxisLatch();
  readonly #panner = new TimelinePanner((deltaPx) => this.#pan(deltaPx));
  readonly #zoomFrame = new TimelineZoomFrame((zoom) => this.#zoomNow(zoom));
  readonly #safariPinch = new SafariPinch((zoom) => this.zoomBy(zoom));
  readonly #zoomSettle = new ZoomGestureSettle((span) =>
    analytics.capture("stories_timeline_zoomed", {
      zoom: "custom",
      span_days: Math.round(span / TIMELINE_DAY_MS),
    }),
  );
  #clock = $state(Date.now());
  #rendered = $state.raw<TimelineDomain>({ start: 0, end: 0 });
  #live: TimelineDomain = { start: 0, end: 0 };

  readonly #now = $derived.by(() => this.#options.now() ?? this.#clock);
  readonly #preset = $derived(Option.getOrUndefined(presetFor(domainSpan(this.#rendered))));
  readonly #scale = $derived.by(() =>
    createTimelineScale({
      domain: renderWindow(this.#rendered),
      width: this.#options.width() * TIMELINE_RENDER_SPANS,
    }),
  );
  readonly #axis = $derived(ticksFor(this.#scale));
  readonly #gridLines = $derived(gridLinesFor(this.#axis));
  readonly #momentsRange = $derived(momentsWindow(this.#rendered));
  readonly #todayX = $derived.by(() => {
    const x = this.#scale(this.#now);

    return x >= 0 && x <= this.#scale.range()[1] ? x : undefined;
  });

  constructor(options: TimelineViewportOptions) {
    this.#options = options;
    this.#settle(this.#todayDomain(clampSpan(options.initialSpan())));

    $effect(() => {
      if (options.now() !== undefined) return;

      const clock = setInterval(() => {
        this.#clock = Date.now();
      }, CLOCK_TICK_MS);

      return () => clearInterval(clock);
    });

    $effect(() => {
      const width = options.width();

      options.surface();
      untrack(() =>
        this.#writePan(panOffsetPx({ rendered: this.#rendered, live: this.#live, width })),
      );
    });

    $effect(() => {
      const surface = options.surface();

      if (surface === null) return;

      const offs = [
        on(surface, "gesturestart", this.#safariPinch.start),
        on(surface, "gesturechange", this.#safariPinch.change),
        on(surface, "gestureend", this.#safariPinch.end),
      ];

      return () => {
        for (const off of offs) off();
      };
    });

    $effect(() => () => {
      this.#panner.stop();
      this.#zoomFrame.stop();
      this.#zoomSettle.flush();
    });
  }

  get preset() {
    return this.#preset;
  }

  get now() {
    return this.#now;
  }

  get scale() {
    return this.#scale;
  }

  get inset() {
    return this.#options.width();
  }

  get axis() {
    return this.#axis;
  }

  get gridLines() {
    return this.#gridLines;
  }

  get momentsRange() {
    return this.#momentsRange;
  }

  get todayX() {
    return this.#todayX;
  }

  setZoom(zoom: TimelineZoomLevel, anchor = this.#anchorRatio()) {
    if (zoom === this.#preset) return;

    const at = this.#live.start + anchor * domainSpan(this.#live);
    const glide = this.#options.glide ?? ((apply: () => void) => apply());

    this.#zoomFrame.stop();
    this.#zoomSettle.flush();
    glide(() => {
      this.#panner.stop();
      this.#settle(
        clampDomain({
          domain: domainAt({ span: zoomSpan(zoom), at, ratio: anchor }),
          now: this.#now,
        }),
      );
    });
    analytics.capture("stories_timeline_zoomed", { zoom, span_days: ZOOM_SPAN_DAYS[zoom] });
  }

  readonly panBy = (deltaPx: number) => {
    this.#panner.nudge(deltaPx);
  };

  readonly stopPanning = () => {
    this.#panner.stop();
  };

  readonly zoomBy = (zoom: TimelineZoomBy) => {
    this.#zoomFrame.push(zoom);
    this.#options.onGestureZoom?.();
  };

  goToToday() {
    this.#panner.stop();
    this.#settle(this.#todayDomain(domainSpan(this.#live)));
  }

  readonly wheel = (event: WheelEvent) => {
    const unit = wheelUnit(event, this.#options.width());

    if (event.ctrlKey) {
      event.preventDefault();
      if (!this.#safariPinch.active) {
        this.zoomBy({ ratio: wheelZoomRatio(event.deltaY * unit), clientX: event.clientX });
      }
      return;
    }

    const horizontal = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
    const vertical = event.shiftKey ? 0 : event.deltaY;

    if (this.#latch.axisFor({ horizontal, vertical, at: event.timeStamp }) === "y") return;

    event.preventDefault();
    this.#panner.nudge(horizontal * unit);
  };

  readonly keydown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const step = this.#options.width() * KEY_PAN_RATIO;
    const actions: Readonly<Record<string, () => void>> = {
      ArrowLeft: () => this.#step(-step),
      ArrowRight: () => this.#step(step),
      "-": () => this.#zoomToward(presetOutward),
      _: () => this.#zoomToward(presetOutward),
      "=": () => this.#zoomToward(presetInward),
      "+": () => this.#zoomToward(presetInward),
    };

    if (!Object.hasOwn(actions, event.key)) return;

    event.preventDefault();
    actions[event.key]();
  };

  #zoomNow({ ratio, clientX }: TimelineZoomBy) {
    const before = domainSpan(this.#live);
    const domain = zoomDomain({ domain: this.#live, ratio, anchor: this.#pointerRatio(clientX) });

    this.#panner.stop();
    this.#settle(clampDomain({ domain, now: this.#now }));
    if (Math.abs(domainSpan(domain) - before) > SPAN_EPSILON_MS) {
      this.#zoomSettle.note(domainSpan(domain));
    }
  }

  #zoomToward(next: (span: number) => Option.Option<TimelineZoomLevel>) {
    const zoom = next(domainSpan(this.#live));

    if (Option.isSome(zoom)) this.setZoom(zoom.value);
  }

  #step(deltaPx: number) {
    if (prefersReducedMotion.current) this.#panner.nudge(deltaPx);
    else this.#panner.glide(deltaPx);
  }

  #pan(deltaPx: number) {
    const width = this.#options.width();
    const domain = panDomain({ domain: this.#live, deltaPx, width });

    this.#live = clampDomain({ domain, now: this.#now });

    const offset = panOffsetPx({ rendered: this.#rendered, live: this.#live, width });

    if (Math.abs(offset) > width * REBASE_RATIO) this.#commit();
    else this.#writePan(offset);
  }

  #settle(domain: TimelineDomain) {
    this.#live = domain;
    this.#commit();
  }

  #commit() {
    if (!sameDomain(this.#live, this.#rendered)) this.#rendered = this.#live;

    this.#writePan(0);
  }

  #writePan(offsetPx: number) {
    this.#options.surface()?.style.setProperty(TIMELINE_PAN_VAR, `${offsetPx}px`);
  }

  #todayDomain(span: number) {
    return clampDomain({
      domain: domainAt({ span, at: this.#now, ratio: TODAY_RATIO }),
      now: this.#now,
    });
  }

  #anchorRatio() {
    const ratio = domainRatio(this.#live, this.#now);

    return ratio >= 0 && ratio <= 1 ? ratio : 0.5;
  }

  #pointerRatio(clientX: number) {
    const width = this.#options.width();

    if (width <= 0) return 0.5;

    return Math.min(1, Math.max(0, (clientX - this.#options.laneLeft()) / width));
  }
}
