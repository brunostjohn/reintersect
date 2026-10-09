import type { Attachment } from "svelte/attachments";
import type { NavDirection, Point, Viewport } from "#geometry/types.ts";
import type { MapFrame, MapLook, MapView } from "#render/frame.ts";
import type {
  FlyToOptions,
  FocusVia,
  GesturePhase,
  MapControllerOptions,
  MapEnterOptions,
  PointerInput,
  WheelInput,
} from "./types";
import { Match } from "effect";
import { nextHitInDirection } from "#geometry/spatialNav.ts";
import { INTRO_END_MS, INTRO_TAIL_MS, REDUCED_INTRO_MS } from "#model/intro.ts";
import { restingLook } from "#render/map/look.ts";
import { DragSession } from "./dragSession";
import { keyIntent, NAV_UNITS } from "./gestures";
import { safariGestureStep, wheelAction } from "./input";
import { MapFocus } from "./mapFocus.svelte";
import { mapSurface } from "./mapSurface";
import { focusView, pickNode, pickTerritory, territoryView } from "./mapTargets";
import { MapViewState } from "./view";

const ZOOM_STEP = 1.5;

const DOUBLE_CLICK_ZOOM = 2.2;

const ARROW_PAN_SHARE = 0.4;

const FOCUS_FLIGHT_MS = 700;

const FOCUS_RESET_MS = 10_000;

const MOVED_CENTRE = 1e-6;

const MOVED_ZOOM = 1e-5;

const OVERVIEW: MapView = { x: 0, y: 0, z: 1 };

type QueuedFlight = Omit<FlyToOptions, "nowMs">;

interface ShownView {
  readonly view: MapView;
  readonly fit: number;
}

export class MapController {
  readonly #options: MapControllerOptions;
  readonly #focus: MapFocus;
  readonly #drag = new DragSession();
  readonly #look: MapLook;
  #view: MapViewState;
  #viewport: Viewport = { width: 0, height: 0 };
  #queued: QueuedFlight | null = null;
  #shown: ShownView | null = null;
  #gestureScale: number | null = null;
  #introMs = REDUCED_INTRO_MS;

  #canZoomIn = $state(true);
  #canZoomOut = $state(false);
  #canFit = $state(false);

  readonly surface: Attachment<HTMLElement>;

  constructor(options: MapControllerOptions) {
    this.#options = options;
    this.#focus = new MapFocus(options.scene, options.capture);
    this.#look = restingLook(options.scene.world.territories.length);
    this.#view = new MapViewState({ reducedMotion: options.reducedMotion });
    this.surface = mapSurface({
      wheel: (input, point) => this.#wheel(input, point),
      pointerDown: (input) => this.#drag.down(input),
      pointerMove: (input) => this.#pointerMove(input),
      pointerUp: (input, cancelled) => this.#pointerUp(input, cancelled),
      hoverTarget: (point) => this.#hovering(point),
      doubleClick: ({ x, y }) =>
        this.#move((view) => view.zoomAt({ px: x, py: y, factor: DOUBLE_CLICK_ZOOM })),
      key: (event) => this.#key(event),
      gesture: (phase, scale, point) => this.#gesture(phase, scale, point),
    });
  }

  get focus() {
    return this.#focus;
  }

  get announcement() {
    return this.#focus.announcement;
  }

  get canZoomIn() {
    return this.#canZoomIn;
  }

  get canZoomOut() {
    return this.#canZoomOut;
  }

  get canFit() {
    return this.#canFit;
  }

  isAnimating() {
    return (
      this.#queued !== null ||
      this.#view.moving ||
      this.#introMs < INTRO_END_MS + INTRO_TAIL_MS ||
      this.#focus.settling
    );
  }

  resize(viewport: Viewport) {
    this.#resize(viewport);
    this.#options.requestFrame();
  }

  enter({ intro }: MapEnterOptions) {
    this.#view = new MapViewState({ reducedMotion: this.#options.reducedMotion });
    this.#view.resize(this.#viewport);
    this.#queued = null;
    this.#shown = null;
    this.#gestureScale = null;
    this.#introMs = intro && !this.#options.reducedMotion() ? 0 : REDUCED_INTRO_MS;
    this.#focus.clear();
    this.#focus.step(FOCUS_RESET_MS);
    this.#syncChrome();
    this.#options.requestFrame();
  }

  step(nowMs: number, dtMs: number, viewport: Viewport) {
    const reduced = this.#options.reducedMotion();

    if (viewport.width !== this.#viewport.width || viewport.height !== this.#viewport.height) {
      this.#resize(viewport);
    }

    this.#launch(nowMs - dtMs);
    this.#view.step(dtMs, nowMs);
    this.#focus.step(dtMs);
    this.#introMs = reduced ? REDUCED_INTRO_MS : Math.min(REDUCED_INTRO_MS, this.#introMs + dtMs);
    this.#syncChrome();

    const view = this.#view.view();
    const { fit, zoomVelocity } = this.#view;

    return {
      view,
      fit,
      nowMs,
      dtMs,
      introMs: this.#introMs,
      zoomVelocity,
      moved: this.#moved(view, fit),
      focus: this.#focus.frame,
      look: this.#look,
    } satisfies MapFrame;
  }

  view() {
    return this.#view.view();
  }

  focusNode(index: number, via: FocusVia) {
    this.#focus.select(index, via);
    this.#flyToFocus(index);
  }

  zoomIn() {
    this.#zoomCentre(ZOOM_STEP);
  }

  zoomOut() {
    this.#zoomCentre(1 / ZOOM_STEP);
  }

  showAll() {
    this.#fly({ to: OVERVIEW });
  }

  clearFocus() {
    this.#focus.clear();
    this.#options.requestFrame();
  }

  destroy() {
    this.#focus.destroy();
  }

  #resize(viewport: Viewport) {
    this.#viewport = viewport;
    this.#view.resize(viewport);
  }

  #launch(startMs: number) {
    const queued = this.#queued;

    if (queued === null) return;

    this.#queued = null;
    this.#view.flyTo({ ...queued, nowMs: startMs });
  }

  #moved(view: MapView, fit: number) {
    const shown = this.#shown;
    const moved =
      shown === null ||
      shown.fit !== fit ||
      Math.abs(view.x - shown.view.x) > MOVED_CENTRE ||
      Math.abs(view.y - shown.view.y) > MOVED_CENTRE ||
      Math.abs(view.z - shown.view.z) > MOVED_ZOOM;

    if (moved) this.#shown = { view, fit };

    return moved;
  }

  #syncChrome() {
    const view = this.#view;

    this.#canZoomIn = view.canZoomIn;
    this.#canZoomOut = view.canZoomOut;
    this.#canFit = !view.atOverview;
  }

  #fly(flight: QueuedFlight) {
    this.#queued = flight;
    this.#options.requestFrame();
  }

  #move(apply: (view: MapViewState) => void) {
    this.#queued = null;
    apply(this.#view);
    this.#options.requestFrame();
  }

  #flyToFocus(index: number) {
    const to = focusView({
      scene: this.#options.scene,
      index,
      viewport: this.#viewport,
      fit: this.#view.fit,
      zoom: this.#view.view().z,
    });

    this.#fly({ to, durMs: FOCUS_FLIGHT_MS });
  }

  #zoomCentre(factor: number) {
    const { width, height } = this.#viewport;

    this.#move((view) => view.zoomAt({ px: width / 2, py: height / 2, factor }));
  }

  #wheel(input: WheelInput, { x, y }: Point) {
    const action = wheelAction({
      deltaX: input.deltaX,
      deltaY: input.deltaY,
      deltaMode: input.deltaMode,
      ctrlKey: input.ctrlKey,
      viewportH: this.#viewport.height,
      safariGesture: this.#gestureScale !== null,
    });

    Match.value(action).pipe(
      Match.discriminatorsExhaustive("kind")({
        pinch: ({ factor }) => this.#move((view) => view.zoomNow({ px: x, py: y, factor })),
        zoom: ({ factor }) => this.#move((view) => view.zoomAt({ px: x, py: y, factor })),
        pan: ({ dx, dy }) => this.#move((view) => view.panBy(dx, dy)),
        ignore: () => undefined,
      }),
    );
  }

  #gesture(phase: GesturePhase, scale: number, { x, y }: Point) {
    const step = safariGestureStep({ phase, previous: this.#gestureScale, scale });
    const { factor } = step;

    this.#gestureScale = step.scale;

    if (factor === null) return;

    this.#move((view) => view.zoomNow({ px: x, py: y, factor }));
  }

  #pointerMove(input: PointerInput) {
    const move = this.#drag.move(input);

    Match.value(move).pipe(
      Match.discriminatorsExhaustive("kind")({
        pan: ({ dx, dy }) => this.#move((view) => view.dragTo(dx, dy)),
        pinch: (pinch) => this.#move((view) => view.pinchTo(pinch)),
        none: () => undefined,
      }),
    );

    return move.kind !== "none";
  }

  #pointerUp(input: PointerInput, cancelled: boolean) {
    if (cancelled) {
      this.#drag.cancel(input.id);
      return;
    }

    const release = this.#drag.up(input);

    if (release.tap) this.#tap(release);
  }

  #tap(point: Point) {
    const { territories, nodes } = this.#options.hits();
    const box = pickTerritory(territories, point);

    if (box !== undefined) {
      const to = territoryView(this.#options.scene, box.territory);

      if (to !== null) this.#fly({ to });
      return;
    }

    const node = pickNode(nodes, point);

    if (node !== null) {
      this.focusNode(node.index, "pointer");
      return;
    }

    this.clearFocus();
  }

  #hovering(point: Point) {
    const { territories, nodes } = this.#options.hits();

    return pickTerritory(territories, point) !== undefined || pickNode(nodes, point) !== null;
  }

  #moveFocus(direction: NavDirection) {
    const { width, height } = this.#viewport;
    const unit = NAV_UNITS[direction];
    const next = nextHitInDirection({
      hits: this.#options.hits().nodes,
      salience: this.#options.scene.salience,
      from: this.#focus.index,
      direction,
      viewport: this.#viewport,
    });

    if (next !== null) {
      this.focusNode(next, "keyboard");
      return;
    }

    this.#move((view) =>
      view.panBy(unit.x * ARROW_PAN_SHARE * width, unit.y * ARROW_PAN_SHARE * height),
    );
  }

  #recentre() {
    const focus = this.#focus.index;

    if (focus !== null) this.#flyToFocus(focus);
  }

  #escape() {
    if (this.#focus.index === null) {
      this.#options.onBack();
      return;
    }

    this.clearFocus();
  }

  #key(event: KeyboardEvent) {
    const intent = keyIntent(event);

    if (intent === null) return;

    event.preventDefault();

    if (intent.kind === "escape") event.stopPropagation();

    Match.value(intent).pipe(
      Match.discriminatorsExhaustive("kind")({
        move: ({ direction }) => this.#moveFocus(direction),
        pan: ({ delta }) => this.#move((view) => view.panBy(-delta.x, -delta.y)),
        zoom: ({ factor }) => this.#zoomCentre(ZOOM_STEP ** Math.sign(Math.log(factor))),
        fit: () => this.showAll(),
        home: () => this.showAll(),
        centre: () => this.#recentre(),
        escape: () => this.#escape(),
      }),
    );
  }
}
