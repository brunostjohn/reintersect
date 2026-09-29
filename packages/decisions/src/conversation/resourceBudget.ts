import type { DecisionResourcePart, DecisionResourcePartKind } from "./schemas";
import { Array, Order, pipe } from "effect";
import { DECISION_RESOURCE_PARTS_MAX } from "./schemas";

export const DECISION_RESOURCE_MATERIAL_MAX_LENGTH = 40_000;

const MIN_TRUNCATED_PART_LENGTH = 200;

export type BudgetedResourcePart = Omit<DecisionResourcePart, "truncated"> & {
  readonly truncated?: boolean;
};

export interface ApplyResourceBudgetOptions {
  readonly parts: readonly BudgetedResourcePart[];
  readonly limit: number;
  readonly textLimit: number;
}

interface IndexedPart {
  readonly index: number;
  readonly part: DecisionResourcePart;
}

interface BudgetState {
  readonly kept: readonly IndexedPart[];
  readonly omitted: readonly DecisionResourcePartKind[];
  readonly used: number;
  readonly usedText: number;
  readonly closed: boolean;
}

const EMPTY: BudgetState = { kept: [], omitted: [], used: 0, usedText: 0, closed: false };

export const truncateText = (text: string, maxLength: number) =>
  text.length <= maxLength
    ? text
    : text.slice(0, Math.max(0, maxLength)).replace(/[\uD800-\uDBFF]$/, "");

export const encodedLength = (value: unknown) => JSON.stringify(value).length;

const partCost = (part: DecisionResourcePart) => encodedLength(part) + 1;

const fitText = (text: string, room: number): string => {
  const over = encodedLength(text) - 2 - room;

  return over <= 0 ? text : fitText(truncateText(text, text.length - over), room);
};

const byIndex = Order.mapInput(Order.number, (item: IndexedPart) => item.index);

export const applyResourceBudget = ({ parts, limit, textLimit }: ApplyResourceBudgetOptions) => {
  const indexed = Array.map(parts, (part, index) => ({ index, part }));
  const newestFirst = [...Array.take(indexed, 1), ...Array.reverse(Array.drop(indexed, 1))];
  const state = Array.reduce(newestFirst, EMPTY, (current, { index, part }) => {
    if (current.kept.length >= DECISION_RESOURCE_PARTS_MAX) {
      return { ...current, omitted: [...current.omitted, part.kind] };
    }

    const whole = { ...part, truncated: part.truncated ?? false };
    const remaining = limit - current.used;
    const remainingText = textLimit - current.usedText;

    if (!current.closed && partCost(whole) <= remaining && part.text.length <= remainingText) {
      return {
        ...current,
        kept: [...current.kept, { index, part: whole }],
        used: current.used + partCost(whole),
        usedText: current.usedText + part.text.length,
      };
    }

    const room = Math.min(
      remaining - partCost({ ...part, text: "", truncated: true }),
      remainingText,
    );

    if (current.closed || room < MIN_TRUNCATED_PART_LENGTH) {
      return { ...current, omitted: [...current.omitted, part.kind], closed: true };
    }

    const truncated = {
      ...part,
      text: fitText(truncateText(part.text, room), room),
      truncated: true,
    };

    return {
      kept: [...current.kept, { index, part: truncated }],
      omitted: current.omitted,
      used: current.used + partCost(truncated),
      usedText: current.usedText + truncated.text.length,
      closed: true,
    };
  });

  return {
    parts: pipe(
      state.kept,
      Array.sort(byIndex),
      Array.map(({ part }) => part),
    ),
    omittedKinds: pipe(state.omitted, Array.dedupe),
    truncated: Array.some(state.kept, ({ part }) => part.truncated),
    used: state.used,
  };
};
