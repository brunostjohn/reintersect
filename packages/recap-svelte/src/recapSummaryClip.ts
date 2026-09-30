import type { CallClipBody } from "@reintersect/tiptap/isomorphic";
import { snapToWordBoundaries } from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe } from "effect";
import { clampRange, elementsInRange, SKIPPED_SELECTOR, textSkipping } from "./recapClipDom";
import {
  RECAP_TARGET_ATTRIBUTE,
  RECAP_TEXT_ATTRIBUTE,
  RECAP_TEXT_SKIP_ATTRIBUTE,
  recapTargetOf,
} from "./recapTarget";

const TEXT_SELECTOR = `[${RECAP_TEXT_ATTRIBUTE}]`;

// i18n-ignore: CSS selector
const FIELD_SKIPPED_SELECTOR = `[${RECAP_TEXT_SKIP_ATTRIBUTE}], ${SKIPPED_SELECTOR}`;

const fieldLine = (range: Range, field: Element) => {
  const selected = clampRange({ range, start: field, end: field });
  const before = field.ownerDocument.createRange();

  before.setStart(field, 0);
  before.setEnd(selected.startContainer, selected.startOffset);

  const text = textSkipping(field, FIELD_SKIPPED_SELECTOR);
  const start = textSkipping(before.cloneContents(), FIELD_SKIPPED_SELECTOR).length;
  const end = start + textSkipping(selected.cloneContents(), FIELD_SKIPPED_SELECTOR).length;
  const snapped = snapToWordBoundaries({ text, start, end });

  return text.slice(snapped.start, snapped.end).trim();
};

export const recapSummaryBody = (range: Range) =>
  Option.gen(function* () {
    const fields = yield* pipe(
      elementsInRange(range, TEXT_SELECTOR),
      Array.map((field) => ({ field, line: fieldLine(range, field) })),
      Array.filter(({ line }) => line.length > 0),
      Option.liftPredicate(Array.isNonEmptyArray),
    );
    const owner = yield* Option.fromNullable(
      Array.headNonEmpty(fields).field.closest(`[${RECAP_TARGET_ATTRIBUTE}]`),
    );
    const target = yield* recapTargetOf(owner);

    return {
      _tag: "summary",
      target,
      lines: Array.map(fields, ({ line }) => line),
    } satisfies CallClipBody;
  });
