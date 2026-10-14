import type { ScriptEvent, ScriptMessage } from "./events.ts";
import type { ChatScript, ScriptCircle } from "./schema.ts";
import type { GapModel, Prng } from "./types.ts";
import { Array, Option, pipe } from "effect";
import { SMALLTALK } from "#contract/index";
import { DEFAULT_GAP_MODEL, sampleGapMs } from "./gaps.ts";
import { namespaceScript } from "./namespace.ts";
import { createPrng } from "./prng.ts";
import { sortByTime } from "./timeline.ts";

const FOLLOW_UP_MIN_MS = 1000;

const FOLLOW_UP_MAX_MS = 8000;

export interface InterleaveOptions {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly seed: number;
  readonly startAt: string;
  readonly circle: ScriptCircle;
  readonly threads: Array.NonEmptyReadonlyArray<ChatScript>;
  readonly gaps?: GapModel;
  readonly spreadMs?: number;
  readonly smalltalk?: {
    readonly lines: Array.NonEmptyReadonlyArray<string>;
    readonly count: number;
  };
}

interface RetimeOptions {
  readonly events: ReadonlyArray<ScriptEvent>;
  readonly startMs: number;
  readonly gaps: GapModel;
  readonly prng: Prng;
}

const retimeEvents = ({ events, startMs, gaps, prng }: RetimeOptions) =>
  Array.mapAccum(events, Option.none<readonly [number, number]>(), (previous, event) => {
    const atMs = Option.match(previous, {
      onNone: () => startMs,
      onSome: ([originalMs, retimedMs]) => {
        if (event.atMs === originalMs) return retimedMs;
        if (event.kind === "message") return retimedMs + sampleGapMs(gaps, prng);

        return retimedMs + prng.int(FOLLOW_UP_MIN_MS, FOLLOW_UP_MAX_MS);
      },
    });

    return [Option.some([event.atMs, atMs] as const), [event.atMs, atMs] as const];
  })[1];

const retimeAt = (pairs: ReadonlyArray<readonly [number, number]>) => (atMs: number) =>
  pipe(
    Array.findLastIndex(pairs, ([originalMs]) => originalMs <= atMs),
    Option.match({
      onNone: () =>
        pipe(Array.head(pairs), Option.match({ onNone: () => atMs, onSome: ([, at]) => at })),
      onSome: (index) => {
        const [originalMs, retimedMs] = Array.unsafeGet(pairs, index);
        const room = pipe(
          Array.get(pairs, index + 1),
          Option.match({
            onNone: () => atMs - originalMs,
            onSome: ([, next]) => next - retimedMs - 1,
          }),
        );

        return retimedMs + Math.max(0, Math.min(atMs - originalMs, room));
      },
    }),
  );

interface RetimeThreadOptions extends Omit<RetimeOptions, "events"> {
  readonly thread: ChatScript;
}

const retimeThread = ({ thread, ...options }: RetimeThreadOptions) => {
  const pairs = retimeEvents({ events: thread.events, ...options });
  const at = retimeAt(pairs);

  return {
    ...thread,
    events: Array.map(thread.events, (event, index) => ({
      ...event,
      atMs: Array.unsafeGet(pairs, index)[1],
    })),
    expectations: {
      status: Array.map(thread.expectations.status, (entry) => ({
        ...entry,
        atMs: at(entry.atMs),
      })),
      agreed: Array.map(thread.expectations.agreed, (entry) => ({
        ...entry,
        atMs: at(entry.atMs),
      })),
      proactive: Array.map(thread.expectations.proactive, (entry) => ({
        ...entry,
        atMs: at(entry.atMs),
      })),
    },
  };
};

interface SmalltalkOptions {
  readonly options: InterleaveOptions;
  readonly spanMs: number;
  readonly prng: Prng;
}

const smalltalkMessages = ({ options, spanMs, prng }: SmalltalkOptions) => {
  const members = Array.filter(
    Array.flatMap(options.threads, ({ people }) => people),
    ({ kind }) => kind === "member",
  );
  const { smalltalk } = options;

  if (smalltalk === undefined || smalltalk.count < 1) return [];
  if (!Array.isNonEmptyReadonlyArray(members)) return [];

  return Array.map(
    Array.range(1, smalltalk.count),
    (index): ScriptMessage => ({
      kind: "message",
      id: `smalltalk-${index}`,
      atMs: prng.int(0, spanMs),
      circleId: options.circle.id,
      authorId: prng.pick(members).id,
      text: prng.pick(smalltalk.lines),
      pane: false,
      mentions: [],
      references: [],
      attachments: [],
      gold: SMALLTALK,
      hard: false,
    }),
  );
};

export const interleave = (options: InterleaveOptions): ChatScript => {
  const prng = createPrng(options.seed);
  const gaps = options.gaps ?? DEFAULT_GAP_MODEL;
  const spreadMs = options.spreadMs ?? 60_000;

  const threads = Array.map(options.threads, (thread) =>
    retimeThread({
      thread: namespaceScript({ script: thread, prefix: thread.id, circleId: options.circle.id }),
      startMs: prng.int(0, spreadMs),
      gaps,
      prng,
    }),
  );
  const events = Array.flatMap(threads, (thread) => thread.events);
  const spanMs = Array.reduce(events, 0, (latest, { atMs }) => Math.max(latest, atMs));

  return {
    id: options.id,
    title: options.title,
    description: options.description,
    startAt: options.startAt,
    circles: [options.circle],
    people: Array.dedupeWith(
      Array.flatMap(options.threads, ({ people }) => people),
      (a, b) => a.id === b.id,
    ),
    conversations: Array.flatMap(threads, (thread) => thread.conversations),
    events: sortByTime([...events, ...smalltalkMessages({ options, spanMs, prng })]),
    expectations: {
      status: sortByTime(Array.flatMap(threads, (thread) => thread.expectations.status)),
      agreed: sortByTime(Array.flatMap(threads, (thread) => thread.expectations.agreed)),
      proactive: sortByTime(Array.flatMap(threads, (thread) => thread.expectations.proactive)),
    },
    mistakes: Array.flatMap(threads, (thread) => thread.mistakes),
  };
};
