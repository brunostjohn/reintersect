import type { GroupingSkipReason } from "@reintersect/slack-export/grouping";
import type {
  ChannelSpec,
  GoldAuthorship,
  GoldChannel,
  GoldChannelKind,
  GoldDisposition,
} from "#evals/slack/workspace/types";
import { isChannelStillLive } from "@reintersect/slack-export/proposal";
import { Array, HashSet } from "effect";

const FOLDABLE_KINDS: ReadonlyArray<GoldChannelKind> = ["project", "incident"];

const IMPORTANT_ACTIVE_SHARE = 0.6;

interface GoldOptions {
  readonly spec: ChannelSpec;
  readonly activePeople: HashSet.HashSet<string>;
  readonly exportNewestMs: number;
  readonly windowDays: number;
  readonly authorship: GoldAuthorship;
}

interface Outcome {
  readonly disposition: GoldDisposition;
  readonly skipReason: GroupingSkipReason | null;
}

const kept: Outcome = { disposition: "circle", skipReason: null };

const folded: Outcome = { disposition: "fold", skipReason: null };

const skipped = (skipReason: GroupingSkipReason): Outcome => ({ disposition: "skip", skipReason });

const outcomeOf = ({ spec, activePeople, exportNewestMs }: GoldOptions): Outcome => {
  const live = isChannelStillLive({
    isArchived: spec.isArchived,
    newestMessageAtMs: spec.activity.newestMessageAtMs,
    exportNewestMs,
  });

  if (spec.isGeneral) return kept;
  if (FOLDABLE_KINDS.includes(spec.kind) && !live) return folded;
  if (spec.isArchived) return skipped("archived");
  if (!Array.some(spec.members, (id) => HashSet.has(activePeople, id))) return skipped("empty");
  if (spec.posters._tag === "feed") return skipped("botFeed");
  if (spec.activity.recentMessageCount === 0) return skipped("inactive");

  return kept;
};

export const goldChannel = (options: GoldOptions): GoldChannel => {
  const { spec, windowDays, authorship } = options;
  const outcome = outcomeOf(options);
  const isCircle = outcome.disposition === "circle";
  const busy = spec.activity.activeDaysInWindow >= windowDays * IMPORTANT_ACTIVE_SHARE;

  return {
    kind: spec.kind,
    circle: outcome.disposition === "skip" ? null : spec.circle,
    ...outcome,
    important: isCircle && (spec.home || busy),
    activity: spec.activity,
    authorship,
  };
};
