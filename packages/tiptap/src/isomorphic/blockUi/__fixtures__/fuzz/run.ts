import type {
  FuzzAttrs,
  FuzzAudienceSlot,
  FuzzField,
  FuzzMode,
  FuzzProfile,
  FuzzTheme,
} from "./types.ts";
import { Array, Option, Record } from "effect";
import { BLOCK_UI_SUMMARY_MAX_LENGTH } from "#isomorphic/blockUi/attrs/index.ts";
import { BLOCK_UI_LIMITS } from "#isomorphic/blockUi/limits.ts";
import { THEMES } from "./corpus.ts";
import { FuzzRandom, fuzzSeedState } from "./random.ts";
import { FuzzText } from "./text.ts";

const CHAOS_PROFILES: ReadonlyArray<FuzzProfile> = [
  "wide",
  "deep",
  "long",
  "dense",
  "mixed",
  "table",
];

const ROOT_NODES: { readonly [Profile in FuzzProfile]: readonly [number, number] } = {
  plain: [6, 34],
  wide: [140, BLOCK_UI_LIMITS.nodes],
  deep: [30, 90],
  long: [8, 40],
  dense: [80, BLOCK_UI_LIMITS.nodes],
  mixed: [10, 160],
  table: [4, 24],
};

const TEXT_RESERVE = 400;
const BYTES_BUDGET = 52 * 1024;

interface Handle {
  readonly scope: number;
  readonly handle: string;
}

interface Checkpoint {
  readonly textLeft: number;
  readonly bytesLeft: number;
  readonly images: number;
  readonly maxTable: boolean;
  readonly handles: number;
  readonly slots: number;
  readonly fields: number;
}

export interface FuzzRunOptions {
  readonly seed: number;
  readonly mode: FuzzMode;
  readonly scale: number;
}

export class FuzzRun {
  readonly seed: number;
  readonly mode: FuzzMode;
  readonly rng: FuzzRandom;
  readonly profile: FuzzProfile;
  readonly theme: FuzzTheme;
  readonly text: FuzzText;
  readonly summary: string;
  readonly rootNodes: number;
  #textLeft: number;
  #bytesLeft: number;
  #images = 0;
  #maxTable = false;
  #counter = 0;
  #scope = 0;
  #scopes = 0;
  #handles: ReadonlyArray<Handle> = [];
  #slots: ReadonlyArray<FuzzAudienceSlot> = [];
  #fields: ReadonlyArray<FuzzField> = [];

  constructor({ seed, mode, scale }: FuzzRunOptions) {
    this.seed = seed;
    this.mode = mode;
    this.rng = new FuzzRandom(fuzzSeedState(seed, mode));
    this.profile = mode === "chaos" ? this.rng.pick(CHAOS_PROFILES) : "plain";
    this.theme = this.rng.pick(Record.keys(THEMES));
    this.text = new FuzzText({
      rng: this.rng,
      mode,
      profile: this.profile,
      corpus: THEMES[this.theme],
    });

    const [low, high] = ROOT_NODES[this.profile];

    this.summary = this.text.sentence(BLOCK_UI_SUMMARY_MAX_LENGTH);
    this.rootNodes = Math.max(4, Math.floor(this.rng.int(low, high) * scale));
    this.#textLeft = Math.floor((BLOCK_UI_LIMITS.totalText - TEXT_RESERVE) * scale);
    this.#bytesLeft = Math.floor(BYTES_BUDGET * scale);
  }

  get chaos() {
    return this.mode === "chaos";
  }

  get textLeft() {
    return this.#textLeft;
  }

  get bytesLeft() {
    return this.#bytesLeft;
  }

  get imagesLeft() {
    return BLOCK_UI_LIMITS.images - this.#images;
  }

  get slots() {
    return this.#slots;
  }

  get fields() {
    return this.#fields;
  }

  next() {
    this.#counter += 1;

    return this.#counter;
  }

  spendText(length: number) {
    this.#textLeft = Math.max(0, this.#textLeft - length);
  }

  spendAttrs(attrs: FuzzAttrs | undefined) {
    this.#bytesLeft -= attrs === undefined ? 24 : JSON.stringify(attrs).length + 32;
  }

  spendBytes(bytes: number) {
    this.#bytesLeft -= bytes;
  }

  claimMaxTable() {
    if (this.profile !== "table" || this.#maxTable) return false;

    this.#maxTable = true;

    return true;
  }

  takeImage() {
    this.#images += 1;
  }

  addHandle(handle: string) {
    this.#handles = [...this.#handles, { scope: this.#scope, handle }];
  }

  handles() {
    return Array.filterMap(this.#handles, ({ scope, handle }) =>
      scope === this.#scope ? Option.some(handle) : Option.none(),
    );
  }

  addField(field: FuzzField) {
    this.#fields = [...this.#fields, field];
  }

  inSlotScope<A>(build: () => A) {
    const outer = this.#scope;

    this.#scopes += 1;
    this.#scope = this.#scopes;

    const built = build();

    this.#scope = outer;

    return built;
  }

  addSlot(slot: FuzzAudienceSlot) {
    this.#slots = [...this.#slots, slot];
  }

  checkpoint(): Checkpoint {
    return {
      textLeft: this.#textLeft,
      bytesLeft: this.#bytesLeft,
      images: this.#images,
      maxTable: this.#maxTable,
      handles: this.#handles.length,
      slots: this.#slots.length,
      fields: this.#fields.length,
    };
  }

  restore(checkpoint: Checkpoint) {
    this.#textLeft = checkpoint.textLeft;
    this.#bytesLeft = checkpoint.bytesLeft;
    this.#images = checkpoint.images;
    this.#maxTable = checkpoint.maxTable;
    this.#handles = this.#handles.slice(0, checkpoint.handles);
    this.#slots = this.#slots.slice(0, checkpoint.slots);
    this.#fields = this.#fields.slice(0, checkpoint.fields);
  }
}
