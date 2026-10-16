import { m } from "@reintersect/copy/messages";
import { Number, Option, pipe } from "effect";
import { formatBlockNumber } from "./number.ts";

export interface ProgressView {
  readonly fraction: number;
  readonly text: string;
  readonly percent: string;
  readonly spoken: string;
}

export interface ProgressViewOptions {
  readonly value: number;
  readonly max?: number | undefined;
  readonly unit?: string | undefined;
  readonly hydrated: boolean;
}

const DEFAULT_MAX = 100;

export const progressView = ({ value, max, unit, hydrated }: ProgressViewOptions): ProgressView => {
  const fraction = Number.clamp(value / (max ?? DEFAULT_MAX), { minimum: 0, maximum: 1 });
  const percent = formatBlockNumber({ value: fraction, format: "percent", hydrated }).text;
  const amount = (number: number) =>
    formatBlockNumber({ value: number, density: "full", hydrated }).text;

  return Option.match(Option.fromNullable(max), {
    onNone: () => ({ fraction, text: percent, percent, spoken: percent }),
    onSome: (limit) => {
      const amounts = { value: amount(value), max: amount(limit) };
      const text = pipe(
        Option.fromNullable(unit),
        Option.match({
          onNone: () => m.integration_blocks_data_progress_of(amounts),
          onSome: (shownUnit) =>
            m.integration_blocks_data_progress_of_unit({ ...amounts, unit: shownUnit }),
        }),
      );

      return {
        fraction,
        text,
        percent,
        spoken: m.integration_blocks_data_progress_spoken({ text, percent }),
      };
    },
  });
};
