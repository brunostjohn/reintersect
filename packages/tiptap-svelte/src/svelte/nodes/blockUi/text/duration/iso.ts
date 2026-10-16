import { Array, Duration } from "effect";

const DATE_UNITS = [["D", Duration.toMillis(Duration.days(1))]] as const;

const TIME_UNITS = [
  ["H", Duration.toMillis(Duration.hours(1))],
  ["M", Duration.toMillis(Duration.minutes(1))],
  ["S", Duration.toMillis(Duration.seconds(1))],
] as const;

const designators = (remaining: number, units: ReadonlyArray<readonly [string, number]>) =>
  Array.reduce(units, { remaining, text: "" }, (state, [unit, size]) =>
    state.remaining >= size
      ? {
          remaining: state.remaining % size,
          text: `${state.text}${Math.floor(state.remaining / size)}${unit}`,
        }
      : state,
  );

export const isoDuration = (ms: number) => {
  const days = designators(ms, DATE_UNITS);
  const time = designators(days.remaining, TIME_UNITS);
  const clock = time.text === "" ? "" : `T${time.text}`;
  const iso = `P${days.text}${clock}`;

  return iso === "P" ? "PT0S" : iso;
};
