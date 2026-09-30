import type { TextReactionSnap } from "$lib/analytics/types";
import type { CurrentSelectionAnchor, SelectionSpan } from "./selectionAnchor.svelte";
import type { SelectionAnchorTarget } from "./types.ts";
import {
  isNearlySameRange,
  rangeOverlapRatio,
  resolveTextAnchor,
  TEXT_ANCHOR_EXACT_MAX_LENGTH,
  type TextAnchor,
  type TextRange,
  textAnchorEquivalence,
} from "@reintersect/tiptap/isomorphic";
import {
  anchorFromRange,
  buildAnchorTextIndex,
  closestAnchorContainer,
  snapRangeToWords,
} from "@reintersect/tiptap-svelte";
import { Array, Number, Option, Order, pipe } from "effect";

export interface AnchoredBodyCandidate {
  readonly key: string;
  readonly anchor: TextAnchor;
}

export type AnchorTargetLookup = (container: HTMLElement) => SelectionAnchorTarget | null;

export interface AnchoredBodyHandle {
  readonly target: () => SelectionAnchorTarget | null;
  readonly anchors: () => readonly AnchoredBodyCandidate[];
  readonly setSelectionTarget: (key: string | null) => void;
  readonly setPreview: (range: Range | null) => void;
}

export interface MagneticSpan extends SelectionSpan {
  readonly key: string;
}

interface MagneticCandidate extends AnchoredBodyCandidate {
  readonly range: TextRange;
  readonly overlap: number;
}

interface FindMagneticCandidateOptions {
  readonly text: string;
  readonly own: TextRange;
  readonly candidates: readonly AnchoredBodyCandidate[];
}

interface ReadMagneticSpanOptions {
  readonly container: HTMLElement;
  readonly own: TextAnchor;
  readonly candidates: readonly AnchoredBodyCandidate[];
}

interface WithSelectionSnapOptions {
  readonly magnetic: MagneticSpan | null;
  readonly useOwn: boolean;
}

export const readRangeAnchor = (
  range: Range,
  targetOf: AnchorTargetLookup,
): CurrentSelectionAnchor | null => {
  if (range.collapsed) return null;

  const container = closestAnchorContainer(range.startContainer);
  if (!container || container !== closestAnchorContainer(range.endContainer)) return null;

  const target = targetOf(container);
  if (!target) return null;

  const snapped = snapRangeToWords({ container, range });
  const anchor = snapped && anchorFromRange({ container, range: snapped });
  if (!(snapped && anchor) || anchor.exact.length > TEXT_ANCHOR_EXACT_MAX_LENGTH) return null;

  const raw = anchorFromRange({ container, range });
  const wordSnapped = raw === null || !textAnchorEquivalence(raw, anchor);
  const own = {
    range: snapped,
    anchor,
    rect: snapped.getBoundingClientRect(),
    text: snapped.toString(),
  };

  return {
    ...own,
    target,
    container,
    own,
    wordSnapped,
    magnetic: null,
    useOwn: false,
    snap: wordSnapped ? "word" : "none",
  };
};

export const readSelectionAnchor = (selection: Selection | null, targetOf: AnchorTargetLookup) =>
  selection && selection.rangeCount > 0 && !selection.isCollapsed
    ? readRangeAnchor(selection.getRangeAt(0), targetOf)
    : null;

const byOverlapDescending = Order.mapInput(
  Order.reverse(Number.Order),
  (candidate: MagneticCandidate) => candidate.overlap,
);

const findMagneticCandidate = ({ text, own, candidates }: FindMagneticCandidateOptions) =>
  pipe(
    Array.filterMap(candidates, ({ key, anchor }) =>
      pipe(
        Option.fromNullable(resolveTextAnchor({ text, anchor })),
        Option.filter(
          (range) =>
            range.start === anchor.start && isNearlySameRange({ text, left: own, right: range }),
        ),
        Option.map(
          (range): MagneticCandidate => ({
            key,
            anchor,
            range,
            overlap: rangeOverlapRatio(own, range),
          }),
        ),
      ),
    ),
    Array.sort(byOverlapDescending),
    Array.head,
  );

export const readMagneticSpan = ({ container, own, candidates }: ReadMagneticSpanOptions) => {
  if (candidates.length === 0) return null;

  const index = buildAnchorTextIndex(container);
  const ownRange = { start: own.start, end: own.start + own.exact.length };

  return pipe(
    findMagneticCandidate({ text: index.text, own: ownRange, candidates }),
    Option.flatMap(({ key, anchor, range }) =>
      pipe(
        Option.fromNullable(index.rangeFromOffsets(range.start, range.end)),
        Option.map(
          (domRange): MagneticSpan => ({
            key,
            anchor,
            range: domRange,
            rect: domRange.getBoundingClientRect(),
            text: domRange.toString(),
          }),
        ),
      ),
    ),
    Option.getOrNull,
  );
};

export const withSelectionSnap = (
  current: CurrentSelectionAnchor,
  { magnetic, useOwn }: WithSelectionSnapOptions,
): CurrentSelectionAnchor => {
  const joined = magnetic !== null && !useOwn;
  const span = joined ? magnetic : current.own;
  const ownSnap: TextReactionSnap = current.wordSnapped ? "word" : "none";

  return {
    ...current,
    range: span.range,
    anchor: span.anchor,
    rect: span.rect,
    text: span.text,
    magnetic,
    useOwn,
    snap: joined ? "existing" : ownSnap,
  };
};

export const selectionTargetKey = (current: CurrentSelectionAnchor) =>
  current.useOwn ? null : (current.magnetic?.key ?? null);
