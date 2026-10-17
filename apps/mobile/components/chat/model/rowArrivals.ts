import { Array, Option } from "effect";

export const ARRIVAL_ANIMATE_MAX = 4;
export const ARRIVAL_FRESH_MS = 1200;
export const ARRIVED_MEMORY = 120;
export const SENT_HERE_MEMORY = 20;

export type RowArrivalKind = "own" | "other";

export interface RowArrival {
  readonly key: string;
  readonly kind: RowArrivalKind;
}

export interface ArrivalScan {
  readonly generation: number;
  readonly keys: ReadonlyArray<string>;
  readonly startProven: boolean;
  readonly endProven: boolean;
  readonly settled: boolean;
}

export interface ArrivalBaseline {
  readonly generation: number;
  readonly keys: ReadonlySet<string>;
  readonly endProven: boolean;
  readonly provenEmpty: boolean;
}

export interface ArrivedRow {
  readonly kind: RowArrivalKind;
  readonly at: number;
}

export interface RowArrivalMotion {
  readonly kind: RowArrivalKind;
  readonly playing: boolean;
}

const NO_ARRIVALS: ReadonlyArray<RowArrival> = [];

export const arrivalBaseline = ({
  generation,
  keys,
  startProven,
  endProven,
}: ArrivalScan): ArrivalBaseline => ({
  generation,
  keys: new Set(keys),
  endProven,
  provenEmpty: keys.length === 0 && startProven && endProven,
});

interface DetectArrivalsOptions {
  readonly baseline: ArrivalBaseline | null;
  readonly scan: ArrivalScan;
  readonly isOwn: (key: string) => boolean;
}

interface KnownSpanOptions {
  readonly baseline: ArrivalBaseline;
  readonly keys: ReadonlyArray<string>;
  readonly isOwn: (key: string) => boolean;
}

const knownSpan = ({ baseline, keys, isOwn }: KnownSpanOptions) => {
  if (baseline.provenEmpty) return Option.some({ from: 0, after: 0 });

  const known = (key: string) => baseline.keys.has(key);

  return Option.zipWith(
    Array.findFirstIndex(keys, known),
    Array.findLastIndex(keys, known),
    (first, last) => ({
      from: Option.match(
        Array.findLastIndex(keys, (key) => known(key) && !isOwn(key)),
        { onNone: () => first, onSome: (tail) => tail + 1 },
      ),
      after: last + 1,
    }),
  );
};

export const detectArrivals = ({ baseline, scan, isOwn }: DetectArrivalsOptions) => {
  if (baseline === null || !scan.settled || baseline.generation !== scan.generation) {
    return NO_ARRIVALS;
  }

  return Option.match(knownSpan({ baseline, keys: scan.keys, isOwn }), {
    onNone: () => NO_ARRIVALS,
    onSome: ({ from, after }) =>
      Array.filterMap(scan.keys, (key, index) =>
        index < from || baseline.keys.has(key) || (index >= after && !baseline.endProven)
          ? Option.none()
          : Option.some<RowArrival>({ key, kind: isOwn(key) ? "own" : "other" }),
      ),
  });
};

interface ArrivalSplitOptions {
  readonly arrivals: ReadonlyArray<RowArrival>;
  readonly away: boolean;
}

export const animatedArrivals = ({ arrivals, away }: ArrivalSplitOptions) =>
  arrivals.length > ARRIVAL_ANIMATE_MAX
    ? NO_ARRIVALS
    : Array.filter(arrivals, ({ kind }) => kind === "own" || !away);

export const unseenArrivals = ({ arrivals, away }: ArrivalSplitOptions) =>
  away ? Array.filter(arrivals, ({ kind }) => kind === "other").length : 0;

interface SentHereOptions {
  readonly sent: ReadonlySet<string>;
  readonly key: string;
}

export const rememberSentHere = ({ sent, key }: SentHereOptions) =>
  new Set([...Array.takeRight([...sent], SENT_HERE_MEMORY - 1), key]);

interface StickArrivalOptions {
  readonly arrivals: ReadonlyArray<RowArrival>;
  readonly sentHere: ReadonlySet<string>;
}

export const sticksToEnd = ({ arrivals, sentHere }: StickArrivalOptions) =>
  Array.some(arrivals, ({ key, kind }) => kind === "own" && sentHere.has(key));

interface RememberOptions {
  readonly arrived: ReadonlyMap<string, ArrivedRow>;
  readonly arrivals: ReadonlyArray<RowArrival>;
  readonly at: number;
}

export const rememberArrivals = ({ arrived, arrivals, at }: RememberOptions) =>
  arrivals.length === 0
    ? arrived
    : new Map(
        Array.takeRight(
          [
            ...arrived,
            ...Array.map(arrivals, ({ key, kind }): readonly [string, ArrivedRow] => [
              key,
              { kind, at },
            ]),
          ],
          ARRIVED_MEMORY,
        ),
      );

interface MotionOptions {
  readonly key: string;
  readonly pending: ReadonlyArray<RowArrival>;
  readonly arrived: ReadonlyMap<string, ArrivedRow>;
  readonly now: number;
}

export const arrivalMotion = ({ key, pending, arrived, now }: MotionOptions) =>
  Option.orElse(
    Option.map(
      Array.findFirst(pending, (arrival) => arrival.key === key),
      ({ kind }): RowArrivalMotion => ({ kind, playing: true }),
    ),
    () =>
      Option.map(
        Option.fromNullable(arrived.get(key)),
        ({ kind, at }): RowArrivalMotion => ({ kind, playing: now - at < ARRIVAL_FRESH_MS }),
      ),
  );
