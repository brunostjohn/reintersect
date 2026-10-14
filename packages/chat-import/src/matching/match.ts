import type { ImportedCircleKind } from "#channelKind/types";
import type {
  CircleMatch,
  CircleMatchSource,
  MatchChannel,
  MatchCircle,
  MatchGroup,
  PassedOverCircle,
  PassedOverReason,
  PlannedMatchGroup,
} from "./types.ts";
import { Array, HashSet, Option, Order, pipe } from "effect";
import { tokenizeChannelName } from "#grouping/tokens";
import { SIMILAR_MIN_MEMBER_OVERLAP, SIMILAR_NAME_MIN_SCORE } from "./constants.ts";

const SOURCE_RANK: Readonly<Record<CircleMatchSource, number>> = {
  connected: 0,
  previousImport: 1,
  name: 2,
  similar: 3,
};

export const nameTokens = (name: string) =>
  HashSet.fromIterable(tokenizeChannelName(name.normalize("NFKC").replace(/^#+/u, "")).tokens);

const jaccard = (left: HashSet.HashSet<string>, right: HashSet.HashSet<string>) => {
  const union = HashSet.size(HashSet.union(left, right));

  return union === 0 ? 0 : HashSet.size(HashSet.intersection(left, right)) / union;
};

interface Probe {
  readonly names: ReadonlyArray<string>;
  readonly kind: ImportedCircleKind;
  readonly channels: ReadonlyArray<MatchChannel>;
  readonly allowSimilar: boolean;
  readonly channelEvidence: boolean;
}

interface Candidate extends CircleMatch {
  readonly circle: MatchCircle;
  readonly purpose: number;
}

const nameScore = (names: ReadonlyArray<string>, circle: MatchCircle) => {
  const circleNames = [nameTokens(circle.name), nameTokens(circle.slug)];

  return Array.reduce(
    Array.flatMap(names, (name) =>
      Array.map(circleNames, (tokens) => jaccard(nameTokens(name), tokens)),
    ),
    0,
    (best, score) => Math.max(best, score),
  );
};

const memberIdsOf = (channels: ReadonlyArray<MatchChannel>) =>
  HashSet.fromIterable(Array.flatMap(channels, ({ memberIds }) => memberIds));

const memberOverlap = (probe: Probe, circle: MatchCircle) => {
  const members = memberIdsOf(probe.channels);
  const shared = HashSet.size(
    HashSet.intersection(members, HashSet.fromIterable(circle.memberIds)),
  );
  const smaller = Math.min(HashSet.size(members), circle.memberIds.length);

  return { sharedMembers: shared, memberOverlap: smaller === 0 ? null : shared / smaller };
};

const holdsChannel = (probe: Probe, channelIds: ReadonlyArray<string>) =>
  probe.channelEvidence &&
  Array.some(probe.channels, ({ sourceChannelId }) => Array.contains(channelIds, sourceChannelId));

interface SourceOfOptions {
  readonly probe: Probe;
  readonly circle: MatchCircle;
  readonly score: number;
  readonly overlap: number | null;
}

const sourceOf = ({
  probe,
  circle,
  score,
  overlap,
}: SourceOfOptions): Option.Option<CircleMatchSource> => {
  if (holdsChannel(probe, circle.connectedChannelIds)) return Option.some("connected");
  if (holdsChannel(probe, circle.previousImportChannelIds)) return Option.some("previousImport");
  if (score === 1) return Option.some("name");

  return Option.liftPredicate(
    "similar" as const,
    () =>
      probe.allowSimilar &&
      score >= SIMILAR_NAME_MIN_SCORE &&
      (overlap === null || overlap >= SIMILAR_MIN_MEMBER_OVERLAP),
  );
};

const purposeScore = (probe: Probe, circle: MatchCircle) =>
  jaccard(
    nameTokens(
      Array.join(
        Array.map(probe.channels, ({ purpose }) => purpose),
        " ",
      ),
    ),
    nameTokens(circle.description),
  );

const BY_STRENGTH = Order.combineAll<Candidate>([
  Order.mapInput(Order.number, ({ source }) => SOURCE_RANK[source]),
  Order.reverse(Order.mapInput(Order.number, ({ nameScore: score }) => score)),
  Order.reverse(Order.mapInput(Order.number, ({ memberOverlap: overlap }) => overlap ?? 0)),
  Order.reverse(Order.mapInput(Order.number, ({ purpose }) => purpose)),
  Order.mapInput(Order.number, ({ circle }) => circle.createdAtMs),
  Order.mapInput(Order.string, ({ teamId }) => teamId),
]);

const candidatesFor = (probe: Probe, circles: ReadonlyArray<MatchCircle>) =>
  pipe(
    Array.filterMap(circles, (circle) => {
      const score = nameScore(probe.names, circle);
      const overlap = memberOverlap(probe, circle);

      return Option.map(
        sourceOf({ probe, circle, score, overlap: overlap.memberOverlap }),
        (source): Candidate => ({
          teamId: circle.teamId,
          source,
          nameScore: score,
          ...overlap,
          circle,
          purpose: purposeScore(probe, circle),
        }),
      );
    }),
    Array.sort(BY_STRENGTH),
  );

const blockedBy = (probe: Probe, circle: MatchCircle): Option.Option<PassedOverReason> => {
  if (probe.kind === "chat" && circle.kind === "posts") return Option.some("postsOnly");

  return Option.liftPredicate(
    "wouldWiden" as const,
    () =>
      circle.visibility === "public" && Array.some(probe.channels, ({ isPrivate }) => isPrivate),
  );
};

const toMatch = ({
  teamId,
  source,
  nameScore: score,
  sharedMembers,
  memberOverlap: overlap,
}: Candidate) => ({
  teamId,
  source,
  nameScore: score,
  sharedMembers,
  memberOverlap: overlap,
});

interface ProbeOutcome {
  readonly match: Option.Option<CircleMatch>;
  readonly passedOver: Option.Option<PassedOverCircle>;
}

const probeCircles = (probe: Probe, circles: ReadonlyArray<MatchCircle>): ProbeOutcome => {
  const [usable, blocked] = Array.partition(candidatesFor(probe, circles), ({ circle }) =>
    Option.isSome(blockedBy(probe, circle)),
  );
  const match = Option.map(Array.head(usable), toMatch);

  return {
    match,
    passedOver: Option.flatMap(
      Option.filter(Array.head(blocked), () => Option.isNone(match)),
      ({ circle }) =>
        Option.map(blockedBy(probe, circle), (reason) => ({ teamId: circle.teamId, reason })),
    ),
  };
};

interface Unit {
  readonly originKey: string;
  readonly split: boolean;
  readonly kind: ImportedCircleKind;
  readonly channelIds: Array.NonEmptyReadonlyArray<string>;
  readonly match: Option.Option<CircleMatch>;
  readonly passedOver: Option.Option<PassedOverCircle>;
}

const sameTarget = (matches: ReadonlyArray<CircleMatch>) =>
  Option.filter(Array.head(matches), ({ teamId }) =>
    Array.every(matches, (match) => match.teamId === teamId),
  );

const unitsOf = (group: MatchGroup, circles: ReadonlyArray<MatchCircle>): ReadonlyArray<Unit> => {
  const [first, ...others] = group.channels;
  const single = Array.isEmptyReadonlyArray(others);
  const whole = probeCircles(
    {
      names: single ? [group.name, first.name] : [group.name],
      kind: group.kind,
      channels: group.channels,
      allowSimilar: true,
      channelEvidence: single,
    },
    circles,
  );
  const unit = (fields: Pick<Unit, "split" | "channelIds" | "match" | "passedOver">): Unit => ({
    originKey: group.key,
    kind: group.kind,
    ...fields,
  });

  if (single) {
    return [unit({ split: false, channelIds: [first.sourceChannelId], ...whole })];
  }

  const perChannel = Array.map(group.channels, (channel) => ({
    channel,
    match: probeCircles(
      {
        names: [channel.name],
        kind: group.kind,
        channels: [channel],
        allowSimilar: false,
        channelEvidence: true,
      },
      circles,
    ).match,
  }));
  const target = Option.orElse(whole.match, () =>
    Option.flatMap(Option.all(Array.map(perChannel, ({ match }) => match)), sameTarget),
  );
  const [staying, leaving] = Array.partition(perChannel, ({ match }) =>
    Option.exists(match, ({ teamId }) => !Option.exists(target, (kept) => kept.teamId === teamId)),
  );

  return [
    ...Array.match(staying, {
      onEmpty: () => Array.empty<Unit>(),
      onNonEmpty: (kept) => [
        unit({
          split: false,
          channelIds: Array.map(kept, ({ channel }) => channel.sourceChannelId),
          match: target,
          passedOver: Option.filter(whole.passedOver, () => Option.isNone(target)),
        }),
      ],
    }),
    ...Array.map(leaving, ({ channel, match }) =>
      unit({
        split: true,
        channelIds: [channel.sourceChannelId],
        match,
        passedOver: Option.none(),
      }),
    ),
  ];
};

const mergeUnits = (units: ReadonlyArray<Unit>) =>
  Array.reduce(units, Array.empty<PlannedMatchGroup>(), (planned, unit) => {
    const existing = Option.flatMap(unit.match, ({ teamId }) =>
      Array.findFirstIndex(planned, ({ match }) =>
        Option.exists(match, (other) => other.teamId === teamId),
      ),
    );

    return Option.match(existing, {
      onNone: () =>
        Array.append(planned, {
          originKeys: [unit.originKey],
          split: unit.split,
          kind: unit.kind,
          channelIds: unit.channelIds,
          match: unit.match,
          passedOver: unit.passedOver,
        }),
      onSome: (index) =>
        Array.modify(planned, index, (group) => ({
          ...group,
          originKeys: Array.dedupe(Array.append(group.originKeys, unit.originKey)),
          split: group.split && unit.split,
          channelIds: Array.appendAll(group.channelIds, unit.channelIds),
        })),
    });
  });

export interface PlanCircleMatchesOptions {
  readonly groups: ReadonlyArray<MatchGroup>;
  readonly circles: ReadonlyArray<MatchCircle>;
}

export const planCircleMatches = ({ groups, circles }: PlanCircleMatchesOptions) =>
  mergeUnits(Array.flatMap(groups, (group) => unitsOf(group, circles)));
