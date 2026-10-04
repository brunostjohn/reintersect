import type {
  ChannelFeatures,
  DraftCircle,
  EscalationAnswer,
  GroupingSkipReason,
  Placement,
} from "./types.ts";
import { Array, Data, HashMap, HashSet, Match, Option, pipe, type Record } from "effect";

export type ChannelDecision = Data.TaggedEnum<{
  General: Record.ReadonlyRecord<never, never>;
  JoinsGeneral: { readonly flagged: boolean };
  Circle: { readonly circle: DraftCircle; readonly flagged: boolean };
  Unplaced: Record.ReadonlyRecord<never, never>;
  Fold: { readonly target: Option.Option<string> };
  Skip: { readonly reason: GroupingSkipReason };
}>;

export const ChannelDecision = Data.taggedEnum<ChannelDecision>();

export interface DecisionContext {
  readonly generalIndex: Option.Option<number>;
  readonly companyWide: HashSet.HashSet<number>;
  readonly circleByKey: HashMap.HashMap<string, DraftCircle>;
  readonly seeds: ReadonlyMap<number, string>;
  readonly placements: HashMap.HashMap<number, Placement>;
  readonly escalations: ReadonlyMap<string, EscalationAnswer>;
  readonly confidence: number;
}

export interface DecidedChannel {
  readonly feature: ChannelFeatures;
  readonly decision: ChannelDecision;
}

const anchored = (circle: DraftCircle) => ChannelDecision.Circle({ circle, flagged: false });

export const leaning = (circle: DraftCircle) => ChannelDecision.Circle({ circle, flagged: true });

const knownCircle = (context: DecisionContext, key: Option.Option<string>) =>
  Option.flatMap(key, (value) => HashMap.get(context.circleByKey, value));

const keyOf = (fit: Option.Option<{ readonly circleKey: Option.Option<string> }>) =>
  Option.flatMap(fit, ({ circleKey }) => circleKey);

const confidentAnswer = (context: DecisionContext, answer: EscalationAnswer) =>
  pipe(
    knownCircle(context, answer.circleKey),
    Option.filter(() => answer.circleConfidence >= context.confidence),
    Option.map((circle) =>
      answer.kind === "project"
        ? ChannelDecision.Fold({ target: Option.some(circle.key) })
        : anchored(circle),
    ),
  );

const graphDecision = (context: DecisionContext, feature: ChannelFeatures) => {
  const placement = HashMap.get(context.placements, feature.index);
  const answer = Option.fromNullable(context.escalations.get(feature.channel.sourceChannelId));
  const accepted = Option.filter(placement, ({ outcome }) => outcome === "accept");

  return pipe(
    knownCircle(context, Option.fromNullable(context.seeds.get(feature.index))),
    Option.orElse(() => knownCircle(context, keyOf(accepted))),
    Option.map(anchored),
    Option.orElse(() => Option.flatMap(answer, (fields) => confidentAnswer(context, fields))),
    Option.orElse(() =>
      Option.map(
        Option.orElse(knownCircle(context, keyOf(placement)), () =>
          knownCircle(context, keyOf(answer)),
        ),
        leaning,
      ),
    ),
    Option.getOrElse(() => ChannelDecision.Unplaced()),
  );
};

export const decideChannel = (context: DecisionContext, feature: ChannelFeatures) => {
  if (Option.contains(context.generalIndex, feature.index)) return ChannelDecision.General();

  return Match.value(feature.role).pipe(
    Match.when("skip", () =>
      ChannelDecision.Skip({ reason: Option.getOrThrow(feature.skipReason) }),
    ),
    Match.when("fold", () => ChannelDecision.Fold({ target: Option.none() })),
    Match.when("general", () =>
      Option.isSome(context.generalIndex)
        ? ChannelDecision.JoinsGeneral({ flagged: false })
        : ChannelDecision.Unplaced(),
    ),
    Match.when("graph", () =>
      HashSet.has(context.companyWide, feature.index)
        ? ChannelDecision.JoinsGeneral({ flagged: false })
        : graphDecision(context, feature),
    ),
    Match.exhaustive,
  );
};

export const decidedAs = <Tag extends ChannelDecision["_tag"]>(
  decided: ReadonlyArray<DecidedChannel>,
  tag: Tag,
) =>
  Array.filterMap(decided, ({ feature, decision }) =>
    Option.map(Option.liftPredicate(decision, ChannelDecision.$is(tag)), (variant) => ({
      feature,
      variant,
    })),
  );

export const isFlagged = (decision: ChannelDecision) =>
  (ChannelDecision.$is("Circle")(decision) || ChannelDecision.$is("JoinsGeneral")(decision)) &&
  decision.flagged;
