import type { BlockUiDocument } from "#isomorphic/blockUi/types.ts";
import type { FuzzedBlock, FuzzMode, FuzzOptions } from "./types.ts";
import { Array, Option } from "effect";
import { line } from "#isomorphic/blockUi/__fixtures__/build.ts";
import { BLOCK_UI_CATALOG_VERSION } from "#isomorphic/blockUi/attrs/index.ts";
import { BLOCK_UI_LIMITS } from "#isomorphic/blockUi/limits.ts";
import { BLOCK_UI_ROOT } from "#isomorphic/blockUi/names.ts";
import { times } from "./attrsShared.ts";
import { nodeType } from "./catalog.ts";
import { fuzzAttribution, fuzzTallies, fuzzViewerValues } from "./host.ts";
import { utf8Bytes } from "./inline.ts";
import { rootPlacement } from "./placement.ts";
import { reachCollapsedSections } from "./repair.ts";
import { FuzzRun } from "./run.ts";
import { blockChildren } from "./tree.ts";

const SCALES = [1, 0.6, 0.35, 0.2, 0.1];

const generateDocument = (run: FuzzRun): BlockUiDocument => {
  const children = blockChildren(run, nodeType(BLOCK_UI_ROOT), rootPlacement(run.rootNodes));

  return reachCollapsedSections(run, {
    type: BLOCK_UI_ROOT,
    attrs: { catalog: BLOCK_UI_CATALOG_VERSION, summary: run.summary },
    content: Option.match(children, {
      onNone: () => [line(run.summary)],
      onSome: ({ content }) => content,
    }),
  });
};

const reachedSlots = (run: FuzzRun) =>
  Array.map(run.slots, (slot) => ({ ...slot, tree: reachCollapsedSections(run, slot.tree) }));

const fits = (document: BlockUiDocument) =>
  utf8Bytes(JSON.stringify(document)) <= BLOCK_UI_LIMITS.serializedBytes;

const attempt = (options: FuzzOptions, index: number): FuzzedBlock => {
  const run = new FuzzRun({ ...options, scale: SCALES[index] });
  const document = generateDocument(run);
  const slots = reachedSlots(run);
  const settled =
    index === SCALES.length - 1 || (fits(document) && Array.every(slots, ({ tree }) => fits(tree)));

  if (!settled) return attempt(options, index + 1);

  return {
    seed: options.seed,
    mode: options.mode,
    profile: run.profile,
    document,
    slots,
    tallies: fuzzTallies(run),
    viewerValues: fuzzViewerValues(run),
    attribution: fuzzAttribution(run),
  };
};

export const fuzzBlock = (options: FuzzOptions) => attempt(options, 0);

export interface FuzzBlocksOptions {
  readonly seed: number;
  readonly count: number;
  readonly mode: FuzzMode;
}

export const fuzzBlocks = ({ seed, count, mode }: FuzzBlocksOptions) =>
  times(count, (index) => fuzzBlock({ seed: seed + index, mode }));
