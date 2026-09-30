import type { RecapUnit, RecapUnitGroup, RecapUnitKind } from "./types";
import { Array, Option, pipe } from "effect";
import { clampRange, elementsInRange, SKIPPED_SELECTOR, textSkipping } from "./recapClipDom";
import { RECAP_TARGET_ATTRIBUTE } from "./recapTarget";

export const SEGMENT_ATTRIBUTE = "data-seg";

export const MESSAGE_ATTRIBUTE = "data-recap-message";

export const MESSAGE_SELECTOR = `[${MESSAGE_ATTRIBUTE}]`;

const SEGMENT_SELECTOR = `[${SEGMENT_ATTRIBUTE}]`;

// i18n-ignore: CSS selector
const UNIT_SELECTOR = `${SEGMENT_SELECTOR}, ${MESSAGE_SELECTOR}, [${RECAP_TARGET_ATTRIBUTE}]`;

// i18n-ignore: CSS selector
const FOREIGN_TEXT_SELECTOR = `${UNIT_SELECTOR}, ${SKIPPED_SELECTOR}`;

const unitKind = (element: Element): RecapUnitKind => {
  if (element.matches(SEGMENT_SELECTOR)) return "transcript";
  if (element.matches(MESSAGE_SELECTOR)) return "chat";

  return "summary";
};

const hasOwnText = (range: Range, element: Element) =>
  textSkipping(
    clampRange({ range, start: element, end: element }).cloneContents(),
    FOREIGN_TEXT_SELECTOR,
  ).trim().length > 0;

const joins = (left: RecapUnit, right: RecapUnit) =>
  left.kind === right.kind && left.kind !== "chat";

const unitGroup = (range: Range, units: Array.NonEmptyReadonlyArray<RecapUnit>) => {
  const first = Array.headNonEmpty(units);

  return {
    kind: first.kind,
    first: first.element,
    range: clampRange({ range, start: first.element, end: Array.lastNonEmpty(units).element }),
  } satisfies RecapUnitGroup;
};

export const recapUnitGroups = (range: Range) =>
  pipe(
    elementsInRange(range, UNIT_SELECTOR),
    Array.filter((element) => hasOwnText(range, element)),
    Array.map((element): RecapUnit => ({ kind: unitKind(element), element })),
    Option.liftPredicate(Array.isNonEmptyArray),
    Option.map((units) =>
      Array.map(Array.groupWith(units, joins), (group) => unitGroup(range, group)),
    ),
  );
