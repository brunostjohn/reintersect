import type { AbsentMember } from "./absent";
import type { MemberTopics } from "./absentReads";
import type { CallMoment } from "./types";
import { Array, HashSet, Option, Order, pipe } from "effect";

const NUDGES_PER_MINUTE = 2;

const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/gu;

export interface AbsentMemberTopics extends AbsentMember, Omit<MemberTopics, "memberId"> {}

export interface NudgeDecision {
  readonly memberId: string;
  readonly firstName: string;
  readonly entity: string;
  readonly quote: string;
  readonly reason: "topic";
  readonly away: boolean;
}

export interface DecideNudgesOptions {
  readonly absent: ReadonlyArray<AbsentMemberTopics>;
  readonly confirmed: ReadonlyArray<string>;
  readonly moments: ReadonlyArray<CallMoment>;
  readonly headline: Option.Option<string>;
}

interface ScoredNudge {
  readonly decision: NudgeDecision;
  readonly overlap: number;
}

const byOverlapDescending = Order.reverse(
  Order.mapInput(Order.number, ({ overlap }: ScoredNudge) => overlap),
);

const namesEntity = (text: string, entity: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}])${entity.replace(REGEXP_SPECIAL, "\\$&")}(?![\\p{L}\\p{N}])`,
    "iu",
  ).test(text);

const newestFirst = Order.reverse(Order.mapInput(Order.number, ({ atMs }: CallMoment) => atMs));

const voicesOf = ({ headline, moments }: Pick<DecideNudgesOptions, "headline" | "moments">) => [
  ...pipe(
    moments,
    Array.sort(newestFirst),
    Array.map(({ text }) => text),
  ),
  ...Option.toArray(headline),
];

interface NamedTopic {
  readonly entity: string;
  readonly quote: string;
}

const namedTopic = (voices: ReadonlyArray<string>, shared: ReadonlyArray<string>) =>
  Array.findFirst(voices, (text) =>
    Option.map(
      Array.findFirst(shared, (entity) => namesEntity(text, entity)),
      (entity): NamedTopic => ({ entity, quote: text }),
    ),
  );

export const decideNudges = ({ absent, confirmed, headline, moments }: DecideNudgesOptions) => {
  const heard = HashSet.fromIterable(confirmed);
  const voices = voicesOf({ headline, moments });

  return pipe(
    absent,
    Array.filterMap((member) => {
      const shared = pipe(
        member.entities,
        Array.dedupe,
        Array.filter((entity) => HashSet.has(heard, entity)),
      );

      return Option.map(
        namedTopic(voices, shared),
        ({ entity, quote }): ScoredNudge => ({
          decision: {
            memberId: member.memberId,
            firstName: member.firstName,
            entity,
            quote,
            reason: "topic",
            away: member.away,
          },
          overlap: shared.length,
        }),
      );
    }),
    Array.sort(byOverlapDescending),
    Array.take(NUDGES_PER_MINUTE),
    Array.map(({ decision }) => decision),
  );
};
