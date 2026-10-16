import type { FuzzRun } from "./run.ts";
import type { FuzzAttrs, LabelGroup, Placement } from "./types.ts";
import { Array, Record } from "effect";
import {
  BLOCK_UI_SUMMARY_MAX_LENGTH,
  normalizedLabel,
  RESERVED_ACTION_ICONS,
  StatusStateSchema,
  ToneSchema,
} from "#isomorphic/blockUi/attrs/index.ts";
import { APP_ICON, LUCIDE_ICON_NAMES } from "#isomorphic/blockUi/icons/index.ts";
import { fitText } from "./text.ts";

export const CHIP = 32;
export const ACTION = 32;
export const COLUMN = 24;
export const SHORT = 60;
export const TITLE = 80;
export const PERSON = 64;
export const FILE = 120;
export const ALT = 200;
export const DESCRIPTION = 280;
export const LONG = 2000;
export const UNIT = 12;
export const SUMMARY = BLOCK_UI_SUMMARY_MAX_LENGTH;

export const ICONS: ReadonlyArray<string> = [...LUCIDE_ICON_NAMES, APP_ICON];
export const ACTION_ICONS = Array.filter(
  ICONS,
  (name) => !Array.some(RESERVED_ACTION_ICONS, (reserved) => reserved === name),
);
export const TONES = ToneSchema.literals;
export const STATES = StatusStateSchema.literals;

export interface AttrsContext {
  readonly run: FuzzRun;
  readonly placement: Placement;
}

export type AttrsGenerator = (context: AttrsContext) => FuzzAttrs | undefined;

export const times = <A>(count: number, build: (index: number) => A): ReadonlyArray<A> =>
  count < 1 ? [] : Array.makeBy(count, build);

export const compact = (attrs: { readonly [key: string]: unknown }): FuzzAttrs =>
  Record.filter(attrs, (value) => value !== undefined);

export const maybe = <A>(run: FuzzRun, probability: number, value: () => A) =>
  run.rng.chance(run.chaos ? Math.min(0.9, probability + 0.3) : probability) ? value() : undefined;

const cycled = (run: FuzzRun, pool: ReadonlyArray<string>) =>
  run.chaos
    ? pool[(((run.seed * 7 + run.next()) % pool.length) + pool.length) % pool.length]
    : run.rng.pick(pool);

export const icon = (run: FuzzRun) => cycled(run, ICONS);

export const actionIcon = (run: FuzzRun) => cycled(run, ACTION_ICONS);

export const tone = (run: FuzzRun) => run.rng.pick(TONES);

export const state = (run: FuzzRun) => run.rng.pick(STATES);

export const newLabelGroup = (): LabelGroup => ({ taken: new Set() });

const claimed = (group: LabelGroup, label: string) => {
  const key = normalizedLabel(label);

  if (group.taken.has(key)) return false;

  group.taken.add(key);

  return true;
};

const suffixed = (label: string, max: number, index: number) => {
  const suffix = ` ${index}`;

  return `${fitText(label, Math.max(1, max - suffix.length))}${suffix}`;
};

interface UniqueLabelOptions {
  readonly group: LabelGroup | undefined;
  readonly label: string;
  readonly max: number;
}

export const uniqueLabel = ({ group, label, max }: UniqueLabelOptions): string => {
  if (group === undefined || claimed(group, label)) return label;

  const next = (index: number): string => {
    const candidate = suffixed(label, max, index);

    return claimed(group, candidate) ? candidate : next(index + 1);
  };

  return next(2);
};

export const uniqueLabels = (labels: ReadonlyArray<string>, max: number) => {
  const group = newLabelGroup();

  return Array.map(labels, (label) => uniqueLabel({ group, label, max }));
};

export const actionRef = (run: FuzzRun) =>
  `a${run.chaos ? run.rng.int(0, 9999) : run.next() % 10_000}`;

export const identifier = (prefix: string, run: FuzzRun) => `${prefix}${run.next()}`;

const EXTREME_SIZES = [
  [4000, 40],
  [40, 4000],
  [1, 1],
  [10_000, 10],
  [3, 2000],
  [1920, 1080],
  [2, 3],
] as const;

const PLAIN_SIZES = [
  [1600, 900],
  [1200, 1200],
  [900, 1600],
  [1280, 960],
] as const;

export const assetId = (run: FuzzRun, avatar = false) => {
  if (run.chaos && run.rng.chance(0.12)) return run.rng.pick(["fuzz_missing", "fuzz_broken"]);

  const [width, height] =
    avatar && !run.chaos
      ? [96, 96]
      : run.rng.pick<readonly [number, number]>(run.chaos ? EXTREME_SIZES : PLAIN_SIZES);

  return `fuzz_${width}x${height}_${run.rng.int(0, 359)}`;
};

export const person = (run: FuzzRun) =>
  compact({
    name: run.text.name(PERSON),
    memberId: maybe(run, 0.4, () => identifier("member_", run)),
    avatarAssetId: maybe(run, 0.5, () => assetId(run, true)),
    href: maybe(run, 0.2, () => run.text.url("people")),
  });

export const confirmSpec = (run: FuzzRun) =>
  compact({
    title: run.text.title(TITLE),
    body: maybe(run, 0.6, () => run.text.sentence(DESCRIPTION)),
  });

export const numbers = (run: FuzzRun, count: number, min?: number) =>
  Array.makeBy(count, () => run.text.number(min));
