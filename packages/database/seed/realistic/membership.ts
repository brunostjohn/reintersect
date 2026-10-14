import type { SeedPerson } from "./people";
import type { CircleSpec, SeedProfile } from "./profile";
import { Array, HashSet, Option } from "effect";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "./calibration";
import { hashKey } from "./ids";

export const PIN_POSITIONS = ["a0", "a1", "a2", "a3", "a4", "a5", "a6"] as const;

const AWAY_MIN_DAYS = 31;
const AWAY_SPREAD_DAYS = 12;
const AFTER_OWN_MESSAGE_MS = 4 * MINUTE_MS;

export interface Timed {
  readonly id: string;
  readonly createdAt: Date;
}

export interface OwnMessages {
  readonly first: number;
  readonly last: number;
}

export interface MembershipOptions {
  readonly profile: SeedProfile;
  readonly circle: CircleSpec;
  readonly person: SeedPerson;
  readonly joined: boolean;
  readonly createdAt: number;
  readonly own: Option.Option<OwnMessages>;
  readonly nowMs: number;
}

const visitClassHoursAgo = (hash: number) => {
  const bucket = hash % 20;

  if (bucket < 7) return 0.1 + (hash % 600) / 60;
  if (bucket < 15) return 24 * (1 + (hash % 7));

  return 24 * (8 + (hash % 22));
};

const peekHoursAgo = (hash: number) =>
  hash % 3 === 0 ? Option.some(24 * (1 + (hash % 6))) : Option.none();

const targetVisit = ({ profile, circle, person, joined, nowMs }: MembershipOptions) => {
  const hash = hashKey(`visit:${circle.key}:${person.key}`);
  const override = Option.fromNullable(profile.visitHoursAgo[person.key]?.[circle.key]);

  if (Option.isSome(override)) return Option.some(nowMs - override.value * HOUR_MS);
  if (circle.away.includes(person.key)) {
    return Option.some(nowMs - (AWAY_MIN_DAYS + (hash % AWAY_SPREAD_DAYS)) * DAY_MS);
  }
  if (!joined) return Option.map(peekHoursAgo(hash), (hours) => nowMs - hours * HOUR_MS);

  return Option.some(nowMs - visitClassHoursAgo(hash) * HOUR_MS);
};

export const membershipTimes = (options: MembershipOptions) => {
  const { circle, person, joined, createdAt, own, nowMs } = options;
  const joinedAt = joined
    ? Option.some(
        circle.owner === person.key || circle.away.includes(person.key)
          ? createdAt
          : Option.match(own, { onNone: () => createdAt, onSome: ({ first }) => first }),
      )
    : Option.none<number>();
  const floor = Option.match(own, {
    onNone: () => createdAt,
    onSome: ({ last }) => Math.max(createdAt, last + AFTER_OWN_MESSAGE_MS),
  });
  const lastVisitedAt = Option.map(targetVisit(options), (target) =>
    Math.round(Math.min(nowMs, Math.max(floor, target))),
  );

  return { joinedAt, lastVisitedAt };
};

export const latestAtOrBefore = (rows: ReadonlyArray<Timed>, atMs: Option.Option<number>) =>
  Option.flatMap(atMs, (at) =>
    Option.map(
      Array.last(Array.filter(rows, ({ createdAt }) => createdAt.getTime() <= at)),
      ({ id }) => id,
    ),
  );

interface PinOptions {
  readonly profile: SeedProfile;
  readonly circle: CircleSpec;
  readonly person: SeedPerson;
  readonly joined: boolean;
}

export const pinPosition = ({ profile, circle, person, joined }: PinOptions) =>
  Option.flatMap(
    Option.liftPredicate(profile.pins[person.key] ?? [], () => joined),
    (pinned) =>
      Option.flatMap(
        Array.findFirstIndex(pinned, (key) => key === circle.key),
        (index) => Array.get(PIN_POSITIONS, index),
      ),
  );

export const joinedKeys = (circle: CircleSpec, castKeys: ReadonlyArray<string>) =>
  HashSet.fromIterable([circle.owner, ...circle.away, ...castKeys]);
