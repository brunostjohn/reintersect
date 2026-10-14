import type { Cast } from "./cast";
import type { SeedPerson } from "./people";
import type { CircleSpec, ScriptPick, SeedProfile } from "./profile";
import { corpusById } from "@reintersect/chat-structuring/corpus";
import {
  type ChatScript,
  createPrng,
  namespaceScript,
  type Prng,
  scriptDurationMs,
  scriptMessages,
} from "@reintersect/chat-structuring/script";
import { Array, Option, Order, pipe, Record } from "effect";
import {
  CIRCLE_HOUR_WEIGHTS,
  CIRCLE_WEEKDAY_WEIGHTS,
  DAY_MS,
  HOUR_MS,
  MINUTE_MS,
} from "./calibration";
import { castScript } from "./cast";
import { combineSeed, hashKey } from "./ids";
import { weightedMoment } from "./moments";
import { personByKey } from "./people";
import { scriptPart } from "./scriptPart";

export interface ScriptInstance {
  readonly key: string;
  readonly circleKey: string;
  readonly script: ChatScript;
  readonly cast: Cast;
  readonly startMs: number;
  readonly seed: number;
  readonly curated: boolean;
}

const LOGIN_KEYS = ["bruno", "fabia", "austin"] as const;
const LIVE_CUT_MS = 3 * MINUTE_MS;
const SETTLE_MS = 30 * MINUTE_MS;
const LIVE_TAIL_MS = 500;

interface StartOptions {
  readonly pick: ScriptPick;
  readonly durationMs: number;
  readonly messageTimes: ReadonlyArray<number>;
  readonly nowMs: number;
  readonly days: number;
  readonly prng: Prng;
}

const scheduledStart = ({ durationMs, nowMs, days, prng }: StartOptions) => {
  const start = weightedMoment({
    prng,
    nowMs: nowMs - DAY_MS,
    days: Math.max(1, days - 1),
    weekdayWeights: CIRCLE_WEEKDAY_WEIGHTS,
    hourWeights: CIRCLE_HOUR_WEIGHTS,
  });
  const latest = nowMs - SETTLE_MS - durationMs;

  return start <= latest ? start : latest - prng.int(0, 48) * HOUR_MS;
};

export const instanceStart = (options: StartOptions) => {
  const { pick, durationMs, nowMs } = options;

  if (pick.nowAtMs !== undefined) return nowMs - pick.nowAtMs;
  if (pick.live === true) {
    const cutAt = durationMs - Math.min(LIVE_CUT_MS, durationMs / 10);
    const lastSent = Array.reduce(options.messageTimes, 0, (latest, atMs) =>
      atMs <= cutAt ? Math.max(latest, atMs) : latest,
    );

    return Math.round(nowMs - lastSent - LIVE_TAIL_MS);
  }
  if (pick.endsHoursAgo !== undefined) return nowMs - pick.endsHoursAgo * HOUR_MS - durationMs;

  return scheduledStart(options);
};

interface CastOptions {
  readonly script: ChatScript;
  readonly pick: ScriptPick;
  readonly people: ReadonlyArray<SeedPerson>;
  readonly rotation: number;
  readonly silent: ReadonlyArray<string>;
}

export const castFor = ({ script, pick, people, rotation, silent }: CastOptions): Cast => {
  const humans = Array.sort(
    Array.filterMap(script.people, ({ id, kind }) =>
      kind === "member" ? Option.some(id) : Option.none(),
    ),
    Order.string,
  );
  const overrides: { readonly [personId: string]: string } = pick.cast ?? {};
  const overridden = Record.values(overrides);
  const turn = rotation % Math.max(1, humans.length);
  const free = Array.filter(
    [...Array.drop(humans, turn), ...Array.take(humans, turn)],
    (id) => overrides[id] === undefined,
  );
  const logins = Array.filter(
    LOGIN_KEYS,
    (key) => !(overridden.includes(key) || silent.includes(key)),
  );
  const assigned = { ...Record.fromEntries(Array.zip(free, logins)), ...overrides };

  return Record.fromEntries(
    Array.filterMap(humans, (id) =>
      Option.map(personByKey(people, assigned[id] ?? id), (person) => [id, person] as const),
    ),
  );
};

interface PickInstanceOptions {
  readonly profile: SeedProfile;
  readonly circle: CircleSpec;
  readonly pick: ScriptPick;
  readonly index: number;
  readonly nowMs: number;
}

const pickInstance = ({ profile, circle, pick, index, nowMs }: PickInstanceOptions) => {
  const base = Option.getOrThrowWith(
    corpusById(pick.scriptId),
    () => new Error(`Unknown corpus script ${pick.scriptId}`),
  );
  const key = pick.group ?? `${circle.key}-${index}-${pick.scriptId}`;
  const seed = combineSeed(profile.seed, key);
  const prng = createPrng(seed);
  const part = pick.part === undefined ? base : scriptPart(base, pick.part);
  const cast = castFor({
    script: base,
    pick,
    people: profile.people,
    rotation: hashKey(key),
    silent: [...circle.away, ...circle.peeking],
  });

  return {
    key,
    circleKey: circle.key,
    script: namespaceScript({ script: castScript(part, cast), prefix: key, circleId: circle.key }),
    cast,
    startMs: instanceStart({
      pick,
      durationMs: scriptDurationMs(base),
      messageTimes: Array.map(scriptMessages(base), ({ atMs }) => atMs),
      nowMs,
      days: profile.days,
      prng,
    }),
    seed,
    curated: pick.live === true || pick.nowAtMs !== undefined || pick.endsHoursAgo !== undefined,
  } satisfies ScriptInstance;
};

export const planInstances = (profile: SeedProfile, nowMs: number) =>
  pipe(
    profile.circles,
    Array.flatMap((circle) =>
      Array.map(circle.picks, (pick, index) =>
        pickInstance({ profile, circle, pick, index, nowMs }),
      ),
    ),
  );
