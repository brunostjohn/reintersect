import type { FuzzMode } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
import { Array, Either, Option, Order, Record, Schema } from "effect";
import { UPDATE_STORY_ARGS } from "storybook/internal/core-events";
import { addons } from "storybook/preview-api";

export type FuzzStoryMode = FuzzMode | "both";

export type FuzzStoryTheme = "light" | "dark";

export type FuzzStoryView = "gallery" | "review";

export const FUZZ_WIDTHS = [320, 400, 560, 720] as const;

export const REVIEW_WIDTHS = [320, 560, 720] as const;

export const REVIEW_SEEDS = 6;

export type FuzzWidth = (typeof FUZZ_WIDTHS)[number];

export interface FuzzStoryArgs {
  readonly view: FuzzStoryView;
  readonly seed: number;
  readonly count: number;
  readonly width: FuzzWidth;
  readonly mode: FuzzStoryMode;
  readonly theme: FuzzStoryTheme;
  readonly page: number;
  readonly live: boolean;
}

export interface FuzzRow {
  readonly seed: number;
  readonly mode: FuzzMode;
}

export interface FuzzRowsOptions {
  readonly start: number;
  readonly count: number;
  readonly mode: FuzzStoryMode;
}

export const fuzzRows = ({ start, count, mode }: FuzzRowsOptions): ReadonlyArray<FuzzRow> =>
  count < 1
    ? []
    : Array.makeBy(count, (index) =>
        mode === "both"
          ? { seed: start + Math.floor(index / 2), mode: index % 2 === 0 ? "realistic" : "chaos" }
          : { seed: start + index, mode },
      );

export const reviewRowCount = (mode: FuzzStoryMode) =>
  mode === "both" ? REVIEW_SEEDS * 2 : REVIEW_SEEDS;

export const flagKey = ({ mode, seed }: FuzzRow) => `${mode}:${seed}`;

const FLAGS_STORAGE_KEY = "reintersect.blockUiFuzz.flags";

const decodeFlags = Schema.decodeUnknownOption(Schema.parseJson(Schema.Array(Schema.String)));

export const readFlags = (): ReadonlyArray<string> =>
  Either.match(
    Either.try(() => globalThis.localStorage.getItem(FLAGS_STORAGE_KEY)),
    {
      onLeft: () => [],
      onRight: (raw) =>
        Option.getOrElse(Option.flatMap(Option.fromNullable(raw), decodeFlags), () => []),
    },
  );

export const writeFlags = (flags: ReadonlyArray<string>) =>
  Either.try(() => globalThis.localStorage.setItem(FLAGS_STORAGE_KEY, JSON.stringify(flags)));

const flagOrder = Order.mapInput(Order.tuple(Order.string, Order.number), (flag: string) => {
  const [mode = "", seed = "0"] = flag.split(":");

  return [mode, Number(seed)] as const;
});

export const flaggedLines = (flags: ReadonlyArray<string>) =>
  Array.join(Array.sort(flags, flagOrder), "\n");

const parseArgsParam = (raw: string) =>
  Record.fromEntries(
    Array.filterMap(raw.split(";"), (pair) => {
      const [key, value] = pair.split(":");

      return key && value !== undefined ? Option.some([key, value] as const) : Option.none();
    }),
  );

const syncStandaloneUrl = (updatedArgs: Record.ReadonlyRecord<string, string | number>) => {
  if (window.top !== window) return;

  const url = new URL(window.location.href);
  const merged = { ...parseArgsParam(url.searchParams.get("args") ?? ""), ...updatedArgs };

  url.searchParams.set(
    "args",
    Array.join(
      Array.map(Record.toEntries(merged), ([key, value]) => `${key}:${value}`),
      ";",
    ),
  );
  window.history.replaceState(window.history.state, "", url);
};

export const updateStoryArgs = (
  storyId: string,
  updatedArgs: Record.ReadonlyRecord<string, string | number>,
) => {
  addons.getChannel().emit(UPDATE_STORY_ARGS, { storyId, updatedArgs });
  syncStandaloneUrl(updatedArgs);
};
