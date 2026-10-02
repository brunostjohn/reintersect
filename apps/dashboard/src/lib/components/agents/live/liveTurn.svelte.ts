import type { TranscriptTiming } from "@reintersect/database/agentTranscript";
import type {
  LiveCursorAnchor,
  LiveItem,
  LiveOpenChainPatch,
  LivePart,
  LiveRawStep,
  LiveSegmentRow,
  LiveTurnUpdate,
  PersistedTurn,
} from "./types";
import { Array, Option, Order } from "effect";
import { foldLiveTurn, isFurtherAlong, reuseItems, reuseRows, splitRawSteps } from "./liveFold";
import { createLiveParts, reconcileParts, stepSignature } from "./reconcileParts.svelte";

const EMPTY_ROWS: readonly LiveSegmentRow[] = [];

const EMPTY_ITEMS: readonly LiveItem[] = [];

const EMPTY_ITEMS_BY_CHAIN: ReadonlyMap<number, readonly LiveItem[]> = new Map();

interface LiveStep {
  step: number;
  partIndex: number;
  parts: LivePart[];
  signature: string;
  frozen: boolean;
}

interface RawSplit {
  parts: readonly LivePart[];
  length: number;
  anchors: readonly LiveCursorAnchor[];
  steps: readonly LiveRawStep[];
  end: number;
}

const endOf = ({ partIndex, parts }: Pick<LiveRawStep, "partIndex" | "parts">) =>
  partIndex + parts.length;

const rawAbove = (raw: LiveRawStep, floor: number) => {
  if (raw.partIndex >= floor) return Option.some(raw);
  if (endOf(raw) <= floor) return Option.none();

  return Option.some({ ...raw, partIndex: floor, parts: raw.parts.slice(floor - raw.partIndex) });
};

const storedAbove = (stored: LiveStep, floor: number) => {
  if (stored.partIndex >= floor) return Option.some(stored);
  if (endOf(stored) <= floor) return Option.none();

  const parts = createLiveParts(stored.parts.slice(floor - stored.partIndex));

  return Option.some({ ...stored, partIndex: floor, parts, signature: stepSignature(parts) });
};

const absorbStep = (stored: LiveStep | undefined, raw: LiveRawStep) => {
  if (stored !== undefined && (stored.frozen || isFurtherAlong(stored.parts, raw.parts))) {
    return stored;
  }

  const parts = stored?.parts ?? createLiveParts();

  reconcileParts(parts, raw.parts);

  const signature = stepSignature(parts);

  return stored?.signature === signature && stored.frozen === raw.frozen
    ? stored
    : { step: raw.step, partIndex: raw.partIndex, parts, signature, frozen: raw.frozen };
};

const contiguousRun = (steps: readonly LiveStep[]) =>
  Option.match(Array.head(steps), {
    onNone: () => [],
    onSome: ({ partIndex }) => {
      const [, joined] = Array.mapAccum(
        steps,
        partIndex,
        (expected, step) => [endOf(step), step.partIndex === expected] as const,
      );

      return Array.takeWhile(steps, (_step, index) => joined[index] === true);
    },
  });

const timingSignature = (timing: TranscriptTiming | undefined) =>
  JSON.stringify([timing?.steps.length, timing?.finishedAt, timing?.steps.at(-1)?.finishedAt]);

export class LiveTurn {
  readonly conversationId: string;
  readonly messageId: string;
  #rows = $state.raw(EMPTY_ROWS);
  #items = $state.raw(EMPTY_ITEMS_BY_CHAIN);
  #openChain = $state.raw<LiveOpenChainPatch | undefined>();
  #split: RawSplit | undefined;
  #steps: readonly LiveStep[] = [];
  #persisted: PersistedTurn | undefined;
  #timing: TranscriptTiming | undefined;

  constructor(conversationId: string, messageId: string) {
    this.conversationId = conversationId;
    this.messageId = messageId;
  }

  get rows() {
    return this.#rows;
  }

  itemsOf(anchor: number) {
    return this.#items.get(anchor) ?? EMPTY_ITEMS;
  }

  patchOf(anchor: number) {
    return this.#openChain?.anchor === anchor ? this.#openChain.patch : undefined;
  }

  update({ parts, anchors, timing, persisted }: LiveTurnUpdate) {
    const split = this.#splitOf(parts, anchors);
    const floor = persisted?.persistedParts ?? 0;

    if (split.end <= floor && this.#steps.length === 0 && persisted === this.#persisted) return;

    const steps = new Map(
      Array.map(
        Array.filterMap(this.#steps, (stored) => storedAbove(stored, floor)),
        (stored) => [stored.partIndex, stored] as const,
      ),
    );

    for (const raw of Array.filterMap(split.steps, (step) => rawAbove(step, floor))) {
      steps.set(raw.partIndex, absorbStep(steps.get(raw.partIndex), raw));
    }

    const next = Array.sortWith([...steps.values()], ({ partIndex }) => partIndex, Order.number);
    const nextTiming = timing ?? this.#timing;
    const structural =
      persisted !== this.#persisted ||
      timingSignature(nextTiming) !== timingSignature(this.#timing) ||
      next.length !== this.#steps.length ||
      !Array.every(next, (step, index) => step === this.#steps[index]);

    this.#steps = next;
    this.#persisted = persisted;
    this.#timing = nextTiming;

    if (structural) this.#refold();
  }

  #splitOf(parts: readonly LivePart[], anchors: readonly LiveCursorAnchor[]) {
    const cached = this.#split;

    if (cached?.parts === parts && cached.length === parts.length && cached.anchors === anchors) {
      return cached;
    }

    const steps = splitRawSteps({ parts, anchors });
    const split = {
      parts,
      length: parts.length,
      anchors,
      steps,
      end: Option.match(Array.last(steps), { onNone: () => 0, onSome: endOf }),
    };

    this.#split = split;

    return split;
  }

  #refold() {
    const persisted = this.#persisted;
    const live = contiguousRun(this.#steps);
    const fold =
      persisted === undefined || !Array.isNonEmptyReadonlyArray(live)
        ? undefined
        : foldLiveTurn({
            conversationId: this.conversationId,
            messageId: this.messageId,
            persisted,
            firstPartIndex: Array.headNonEmpty(live).partIndex,
            parts: Array.flatMap(live, ({ parts }) => parts),
            timing: this.#timing,
          });
    const rows = fold === undefined ? EMPTY_ROWS : reuseRows(this.#rows, fold.rows);
    const items = fold === undefined ? EMPTY_ITEMS_BY_CHAIN : reuseItems(this.#items, fold.items);

    if (rows !== this.#rows) this.#rows = rows;
    if (items !== this.#items) this.#items = items;
    if (JSON.stringify(fold?.openChain) !== JSON.stringify(this.#openChain)) {
      this.#openChain = fold?.openChain;
    }
  }
}
