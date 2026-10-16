import type { SelectOption } from "#isomorphic/blockUi/index.ts";
import type { SelectOptionGroup } from "./types.ts";
import { Array, Option, pipe } from "effect";

export const SEARCH_MIN_LENGTH = 2;

export const SEARCH_MAX_RESULTS = 50;

export const SEARCH_DEBOUNCE_MS = 250;

const groupOf = (option: SelectOption) => option.group ?? "";

export const groupSelectOptions = (options: ReadonlyArray<SelectOption>) =>
  pipe(
    Array.map(options, groupOf),
    Array.dedupe,
    Array.map(
      (heading): SelectOptionGroup => ({
        heading,
        options: Array.filter(options, (option) => groupOf(option) === heading),
      }),
    ),
  );

export const optionLabel = (
  options: ReadonlyArray<{ readonly value: string; readonly label: string }>,
  value: string,
) =>
  pipe(
    Array.findFirst(options, (option) => option.value === value),
    Option.map((option) => option.label),
    Option.getOrUndefined,
  );
