import type { Viewport } from "#geometry/types.ts";
import type { MapView } from "#render/frame.ts";
import type { LerpOptions } from "#render/map/curves.ts";
import type {
  FlyToOptions,
  MapViewStateOptions,
  PinchToOptions,
  ZoomAtOptions,
  ZoomNowOptions,
} from "./types";
import { Number } from "effect";
import { clampUnit, easeInOutCubic, lerp } from "#render/map/curves.ts";

const NARROW_WIDTH_PX = 600;

const FIT_WIDTH_SHARE = { narrow: 0.28, wide: 0.33 };

const FIT_HEIGHT_SHARE = 0.36;

const ZOOM_MIN = 1;

const ZOOM_MAX = 16;

const CENTRE_REACH = 1.15;

const FOLLOW_WHEEL_MS = 85;

const FOLLOW_TOUCHPAD_MS = 40;

const SETTLE_LOG_ZOOM = 4e-4;

const SETTLE_CENTRE = 5e-5;

const FLIGHT_MS = 1100;

const REDUCED_FLIGHT_MS = 1;

const FLIGHT_PAN_LEAD = 1.1;

const VELOCITY_BLEND = 0.35;

const LIMIT_SLACK = 1e-3;

const OVERVIEW: MapView = { x: 0, y: 0, z: 1 };

interface MapAnchor {
  readonly sx: number;
  readonly sy: number;
  readonly wx: number;
  readonly wy: number;
}

interface MapFlight {
  readonly from: MapView;
  readonly to: MapView;
  readonly startMs: number;
  readonly durMs: number;
}

const clampZoom = Number.clamp({ minimum: ZOOM_MIN, maximum: ZOOM_MAX });

const clampView = ({ x, y, z }: MapView) => {
  const zoom = clampZoom(z);
  const reach = CENTRE_REACH * (1 - 1 / zoom);
  const centre = { minimum: -reach, maximum: reach };

  return { x: Number.clamp(x, centre), y: Number.clamp(y, centre), z: zoom };
};

const logLerp = ({ from, to, t }: LerpOptions) =>
  Math.exp(lerp({ from: Math.log(from), to: Math.log(to), t }));

export const mapFit = ({ width, height }: Viewport) => {
  const share = FIT_WIDTH_SHARE[width < NARROW_WIDTH_PX ? "narrow" : "wide"];

  return Math.min(width * share, height * FIT_HEIGHT_SHARE);
};

export class MapViewState {
  readonly #reducedMotion: () => boolean;
  #viewport: Viewport = { width: 0, height: 0 };
  #fit = 0;
  #cam: MapView = OVERVIEW;
  #goal: MapView = OVERVIEW;
  #flight: MapFlight | null = null;
  #anchor: MapAnchor | null = null;
  #followTau = FOLLOW_WHEEL_MS;
  #zoomVelocity = 0;

  constructor({ reducedMotion }: MapViewStateOptions) {
    this.#reducedMotion = reducedMotion;
  }

  get fit() {
    return this.#fit;
  }

  get goal() {
    return this.#goal;
  }

  get zoomVelocity() {
    return this.#zoomVelocity;
  }

  get moving() {
    return this.#flight !== null || !this.#atGoal();
  }

  get atOverview() {
    return this.#target().z <= ZOOM_MIN * (1 + LIMIT_SLACK);
  }

  get canZoomIn() {
    return this.#target().z < ZOOM_MAX * (1 - LIMIT_SLACK);
  }

  get canZoomOut() {
    return !this.atOverview;
  }

  view() {
    return this.#cam;
  }

  resize(viewport: Viewport) {
    this.#viewport = viewport;
    this.#fit = mapFit(viewport);
    this.#anchor = null;
  }

  step(dtMs: number, nowMs: number) {
    const previousZ = this.#cam.z;
    const moving = this.#flight === null ? this.#follow(dtMs) : this.#fly(this.#flight, nowMs);

    if (dtMs > 0) {
      const rate = Math.log(this.#cam.z / previousZ) / (dtMs / 1000);

      this.#zoomVelocity = lerp({ from: this.#zoomVelocity, to: rate, t: VELOCITY_BLEND });
    }

    return moving;
  }

  zoomAt({ px, py, factor, tau = FOLLOW_WHEEL_MS }: ZoomAtOptions) {
    const offsetX = px - this.#viewport.width / 2;
    const offsetY = py - this.#viewport.height / 2;
    const wx = this.#cam.x + this.#toWorld(offsetX, this.#cam.z);
    const wy = this.#cam.y + this.#toWorld(offsetY, this.#cam.z);
    const z = clampZoom(this.#goal.z * factor);

    this.#flight = null;
    this.#goal = clampView({
      x: wx - this.#toWorld(offsetX, z),
      y: wy - this.#toWorld(offsetY, z),
      z,
    });
    this.#anchor = { sx: px, sy: py, wx, wy };
    this.#followTau = tau;
  }

  zoomNow(options: ZoomNowOptions) {
    this.zoomAt({ ...options, tau: FOLLOW_TOUCHPAD_MS });
  }

  panBy(dx: number, dy: number) {
    const { x, y, z } = this.#goal;

    this.#flight = null;
    this.#goal = clampView({ x: x + this.#toWorld(dx, z), y: y + this.#toWorld(dy, z), z });
    this.#anchor = null;
    this.#followTau = FOLLOW_TOUCHPAD_MS;
  }

  dragTo(dx: number, dy: number) {
    const { x, y, z } = this.#goal;

    this.#flight = null;
    this.#goal = clampView({ x: x - this.#toWorld(dx, z), y: y - this.#toWorld(dy, z), z });
    this.#cam = { ...this.#cam, x: this.#goal.x, y: this.#goal.y };
    this.#anchor = null;
  }

  pinchTo({ mx, my, ratio, dmx, dmy }: PinchToOptions) {
    this.zoomAt({ px: mx, py: my, factor: ratio });

    const { x, y, z } = this.#goal;

    this.#goal = clampView({ x: x - this.#toWorld(dmx, z), y: y - this.#toWorld(dmy, z), z });
    this.#cam = this.#goal;
    this.#anchor = null;
  }

  flyTo({ to, durMs = FLIGHT_MS, nowMs }: FlyToOptions) {
    const duration = this.#reducedMotion() ? REDUCED_FLIGHT_MS : durMs;

    this.#flight = {
      from: this.#cam,
      to: clampView(to),
      startMs: nowMs,
      durMs: Math.max(REDUCED_FLIGHT_MS, duration),
    };
    this.#anchor = null;
  }

  overview(nowMs: number) {
    this.flyTo({ to: OVERVIEW, nowMs });
  }

  #target() {
    return this.#flight?.to ?? this.#goal;
  }

  #toWorld(px: number, z: number) {
    const scale = this.#fit * z;

    return scale > 0 ? px / scale : 0;
  }

  #atGoal() {
    const cam = this.#cam;
    const goal = this.#goal;

    return (
      Math.abs(Math.log(goal.z / cam.z)) <= SETTLE_LOG_ZOOM &&
      Math.abs(goal.x - cam.x) <= SETTLE_CENTRE &&
      Math.abs(goal.y - cam.y) <= SETTLE_CENTRE
    );
  }

  #pinned({ sx, sy, wx, wy }: MapAnchor, z: number) {
    return clampView({
      x: wx - this.#toWorld(sx - this.#viewport.width / 2, z),
      y: wy - this.#toWorld(sy - this.#viewport.height / 2, z),
      z,
    });
  }

  #follow(dtMs: number) {
    const k = 1 - Math.exp(-Math.max(0, dtMs) / this.#followTau);
    const cam = this.#cam;
    const goal = this.#goal;
    const z = logLerp({ from: cam.z, to: goal.z, t: k });

    this.#cam =
      this.#anchor === null
        ? {
            x: lerp({ from: cam.x, to: goal.x, t: k }),
            y: lerp({ from: cam.y, to: goal.y, t: k }),
            z,
          }
        : this.#pinned(this.#anchor, z);

    if (!this.#atGoal()) return true;

    this.#cam = goal;
    this.#anchor = null;
    this.#followTau = FOLLOW_WHEEL_MS;

    return false;
  }

  #fly({ from, to, startMs, durMs }: MapFlight, nowMs: number) {
    const progress = clampUnit((nowMs - startMs) / durMs);
    const pan = easeInOutCubic(progress * FLIGHT_PAN_LEAD);

    this.#cam = {
      x: lerp({ from: from.x, to: to.x, t: pan }),
      y: lerp({ from: from.y, to: to.y, t: pan }),
      z: logLerp({ from: from.z, to: to.z, t: easeInOutCubic(progress) }),
    };
    this.#goal = this.#cam;
    this.#anchor = null;

    if (progress >= 1) this.#flight = null;

    return true;
  }
}
