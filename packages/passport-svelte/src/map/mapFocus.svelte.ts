import type { PassportCapture, PassportScene } from "#types.ts";
import type { FocusVia } from "./types";
import { BANDS, NODE_TYPES } from "#model/constants.ts";
import { focusAnnouncement, focusKeep } from "./focusCard";

const FOCUS_DWELL_MS = 800;

const FOCUS_TAU_MS = 140;

const SETTLED_DELTA = 0.005;

const SHOWN_UNTIL = 0.01;

export class MapFocus {
  readonly #scene: PassportScene;
  readonly #capture: PassportCapture;
  #shown: number | null = null;
  #keep: Uint8Array | null = null;
  #amount = 0;
  #sinceMs = 0;
  #dwell: ReturnType<typeof setTimeout> | undefined;
  #ordinal = 0;

  #index = $state<number | null>(null);
  #announcement = $state("");

  constructor(scene: PassportScene, capture: PassportCapture) {
    this.#scene = scene;
    this.#capture = capture;
  }

  get index() {
    return this.#index;
  }

  get announcement() {
    return this.#announcement;
  }

  get frame() {
    return { shown: this.#shown, amount: this.#amount, keep: this.#keep, sinceMs: this.#sinceMs };
  }

  get settling() {
    return Math.abs(this.#target() - this.#amount) > SETTLED_DELTA;
  }

  select(index: number, via: FocusVia) {
    if (this.#index === index) return;

    this.#index = index;
    this.#shown = index;
    this.#keep = focusKeep(this.#scene, index);
    this.#sinceMs = 0;
    this.#announcement = focusAnnouncement(this.#scene, index);

    clearTimeout(this.#dwell);
    this.#dwell = setTimeout(() => this.#captureDwell(index, via), FOCUS_DWELL_MS);
  }

  clear() {
    clearTimeout(this.#dwell);
    this.#index = null;
    this.#announcement = "";
  }

  step(dtMs: number) {
    this.#amount += (this.#target() - this.#amount) * (1 - Math.exp(-dtMs / FOCUS_TAU_MS));
    this.#sinceMs += dtMs;

    if (this.#index !== null || this.#amount >= SHOWN_UNTIL) return;

    this.#shown = null;
    this.#keep = null;
  }

  destroy() {
    clearTimeout(this.#dwell);
  }

  #target() {
    return this.#index === null ? 0 : 1;
  }

  #captureDwell(index: number, via: FocusVia) {
    this.#ordinal += 1;
    this.#capture("passport_map_focused", {
      node_type: NODE_TYPES[this.#scene.type[index]],
      band: BANDS[this.#scene.band[index]],
      via,
      focus_ordinal: this.#ordinal,
    });
  }
}
