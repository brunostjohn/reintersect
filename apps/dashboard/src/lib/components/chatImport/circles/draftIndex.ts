import type { CirclePlacement } from "./types";
import { Option } from "effect";
import { SvelteMap } from "svelte/reactivity";
import { placementKey } from "./circleDraftGroup";

const NO_CHANNELS: ReadonlySet<string> = new Set();

export class DraftIndex {
  readonly #placements = new SvelteMap<string, CirclePlacement>();
  readonly #destinations = new Map<string, Set<string>>();
  readonly #versions = new SvelteMap<string, number>();
  #clock = 0;

  placementOf = (id: string) => Option.fromNullable(this.#placements.get(id));

  has = (id: string) => this.#placements.has(id);

  ids = () => Array.from(this.#placements.keys());

  isAt = (id: string, placement: CirclePlacement) => {
    const current = this.#placements.get(id);

    return current !== undefined && placementKey(current) === placementKey(placement);
  };

  version = (destination: CirclePlacement) => this.#versions.get(placementKey(destination)) ?? 0;

  idsIn = (destination: CirclePlacement) => {
    const key = placementKey(destination);

    return this.#versions.has(key) ? (this.#destinations.get(key) ?? NO_CHANNELS) : NO_CHANNELS;
  };

  sizeOf = (destination: CirclePlacement) => this.idsIn(destination).size;

  snapshot = () => new Map(this.#placements);

  place = (id: string, placement: CirclePlacement) => {
    const current = this.#placements.get(id);
    const key = placementKey(placement);

    if (current !== undefined && placementKey(current) === key) return false;
    if (current !== undefined) this.#leave(id, placementKey(current));

    this.#enter(id, key);
    this.#placements.set(id, placement);
    return true;
  };

  remove = (id: string) => {
    const current = this.#placements.get(id);

    if (current === undefined) return;

    this.#leave(id, placementKey(current));
    this.#placements.delete(id);
  };

  touchAll = () => {
    for (const key of new Set([...this.#versions.keys(), ...this.#destinations.keys()])) {
      this.#touch(key);
    }
  };

  #enter = (id: string, key: string) => {
    const members = this.#destinations.get(key) ?? new Set<string>();

    members.add(id);
    this.#destinations.set(key, members);
    this.#touch(key);
  };

  #leave = (id: string, key: string) => {
    this.#destinations.get(key)?.delete(id);
    this.#touch(key);
  };

  #touch = (key: string) => {
    this.#clock += 1;
    this.#versions.set(key, this.#clock);
  };
}
