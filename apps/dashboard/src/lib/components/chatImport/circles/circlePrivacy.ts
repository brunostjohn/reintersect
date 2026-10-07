import type { CircleDraftChannel, CircleDraftGroup, CircleVisibility } from "./types";
import { Array } from "effect";

const NAMED_SOURCES = 3;

const NAME_LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

export const NO_WIDENED: ReadonlySet<string> = new Set();

export const privateSourcesOf = (
  channels: readonly CircleDraftChannel[],
  folds: readonly CircleDraftChannel[],
) => Array.filter(Array.appendAll(channels, folds), ({ isPrivate }) => isPrivate);

export const privateIdsIn = (sources: readonly CircleDraftChannel[]) =>
  Array.map(privateSourcesOf(sources, []), ({ id }) => id);

export const unwidenedOf = (
  { widened }: Pick<CircleDraftGroup, "widened">,
  sources: readonly CircleDraftChannel[],
) => Array.filter(sources, ({ id }) => !widened.has(id));

export const effectiveVisibility = (
  { isGeneral, visibility }: Pick<CircleDraftGroup, "isGeneral" | "visibility">,
  unwidened: number,
): CircleVisibility =>
  isGeneral || (visibility === "public" && unwidened === 0) ? "public" : "private";

interface SourceNamesOptions {
  readonly names: readonly string[];
  readonly more: (count: number) => string;
}

export const sourceNames = ({ names, more }: SourceNamesOptions) =>
  NAME_LIST.format(
    names.length > NAMED_SOURCES + 1
      ? [...Array.take(names, NAMED_SOURCES), more(names.length - NAMED_SOURCES)]
      : names,
  );
