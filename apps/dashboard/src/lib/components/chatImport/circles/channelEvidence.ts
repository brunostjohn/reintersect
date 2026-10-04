import type {
  CircleDraftChannel,
  CircleStats,
  PlacedEvidence,
  ShownSkipReason,
  SkippedEvidence,
} from "./types";
import { disprovenBotFeed } from "@reintersect/zero/mutations";
import { Array, Match, Option, pipe } from "effect";

const NAME_PREFIX_PATTERN = /^([^-_]{2,})[-_]./;

const NO_EVIDENCE: PlacedEvidence = { kind: "none" };

const countValues = (values: readonly string[]) =>
  Array.reduce(values, new Map<string, number>(), (counts, value) =>
    counts.set(value, (counts.get(value) ?? 0) + 1),
  );

export const namePrefix = (name: string) =>
  pipe(
    Option.fromNullable(NAME_PREFIX_PATTERN.exec(name.toLowerCase())),
    Option.flatMap(([, prefix]) => Option.fromNullable(prefix)),
  );

export const circleStats = (
  channels: readonly Pick<CircleDraftChannel, "name" | "memberSourceIds">[],
): CircleStats => ({
  memberCounts: countValues(Array.flatMap(channels, ({ memberSourceIds }) => memberSourceIds)),
  prefixCounts: countValues(Array.filterMap(channels, ({ name }) => namePrefix(name))),
});

export const sharedMemberCount = (
  memberCounts: ReadonlyMap<string, number>,
  memberSourceIds: readonly string[],
) => Array.filter(memberSourceIds, (id) => memberCounts.has(id)).length;

export interface PlacedEvidenceOptions {
  readonly channel: Pick<CircleDraftChannel, "name" | "memberSourceIds">;
  readonly circleKey: string;
  readonly stats: CircleStats;
  readonly counted: boolean;
}

export const placedEvidence = ({
  channel,
  circleKey,
  stats,
  counted,
}: PlacedEvidenceOptions): PlacedEvidence => {
  const self = counted ? 1 : 0;
  const total = channel.memberSourceIds.length;
  const shared = Array.filter(
    channel.memberSourceIds,
    (id) => (stats.memberCounts.get(id) ?? 0) > self,
  ).length;
  const sharedPeople = Option.liftPredicate(
    { kind: "sharedPeople" as const, shared, total, circleKey },
    () => shared > 0,
  );

  return pipe(
    Option.filter(sharedPeople, () => shared * 2 >= total),
    Option.orElse(() =>
      pipe(
        namePrefix(channel.name),
        Option.filter((prefix) => (stats.prefixCounts.get(prefix) ?? 0) > self),
        Option.map((prefix) => ({ kind: "namePrefix" as const, prefix })),
      ),
    ),
    Option.orElse(() => sharedPeople),
    Option.getOrElse(() => NO_EVIDENCE),
  );
};

export interface SkippedEvidenceOptions {
  readonly channel: Pick<
    CircleDraftChannel,
    | "botNames"
    | "newestMessageAt"
    | "activityCoveredSince"
    | "sampledMessageCount"
    | "botMessageCount"
    | "humanAuthorCount"
  >;
  readonly reason: ShownSkipReason;
  readonly windowStartMs: number;
}

export const skippedEvidence = ({
  channel,
  reason,
  windowStartMs,
}: SkippedEvidenceOptions): SkippedEvidence =>
  Match.value(reason).pipe(
    Match.when(
      "botFeed",
      (): SkippedEvidence =>
        disprovenBotFeed(channel) ? { kind: "people" } : { kind: "apps", names: channel.botNames },
    ),
    Match.when("inactive", () =>
      Option.match(Option.fromNullable(channel.newestMessageAt), {
        onSome: (at): SkippedEvidence => ({ kind: "lastMessage", at }),
        onNone: (): SkippedEvidence => ({
          kind: "noMessagesSince",
          since: channel.activityCoveredSince ?? windowStartMs,
        }),
      }),
    ),
    Match.when("archived", () => ({ kind: "archived" as const })),
    Match.when("empty", () => ({ kind: "empty" as const })),
    Match.when("user", () => ({ kind: "user" as const })),
    Match.exhaustive,
  );
