import type { LoadedStoryUnit, StoryUnitDraft, StoryUnitKind } from "#stories/units/types";
import {
  agentChatStoryGate,
  circleStoryGate,
  decodeStoryGate,
  type ParsedStoryGate,
  pairStoryGate,
  StoryGateSchema,
} from "@reintersect/effect/schema";
import { Array, Data, Option, Order, Schema } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import { StoryUnitEligibility } from "#stories/units/types";

export interface CircleReplyCandidate {
  readonly replyId: string;
  readonly teamId: string;
}

export interface DmMessageCandidate {
  readonly messageId: string;
  readonly fromMemberId: string;
  readonly toMemberId: string;
}

export interface AgentSummaryCandidate {
  readonly summaryId: string;
  readonly agentConversationId: string;
}

export type SnapshotCanaryTarget = Data.TaggedEnum<{
  CircleReply: CircleReplyCandidate;
  DmMessage: DmMessageCandidate;
  AgentSummary: AgentSummaryCandidate;
}>;

export const SnapshotCanaryTarget = Data.taggedEnum<SnapshotCanaryTarget>();

export interface PlantCandidates {
  readonly circleReplies: ReadonlyArray<CircleReplyCandidate>;
  readonly dmMessages: ReadonlyArray<DmMessageCandidate>;
  readonly agentSummaries: ReadonlyArray<AgentSummaryCandidate>;
}

export interface PlantTargetIds {
  readonly conversations: ReadonlyArray<string>;
  readonly dmFirstMessages: ReadonlyArray<string>;
  readonly agentChats: ReadonlyArray<string>;
}

const MOST_RECENT_FIRST = Order.combine(
  Order.mapInput(Order.reverse(Order.Date), ({ draft }: LoadedStoryUnit) => draft.lastActivityAt),
  Order.mapInput(Order.string, ({ draft }: LoadedStoryUnit) => draft.sourceKey),
);

const gateIs = (draft: StoryUnitDraft, tag: ParsedStoryGate["_tag"]) =>
  Option.exists(decodeStoryGate(draft.gateKey), (gate) => gate._tag === tag);

export const plantTargetIds = (units: ReadonlyArray<LoadedStoryUnit>) => {
  const eligible = Array.sort(
    Array.filter(units, ({ draft }) => StoryUnitEligibility.$is("Eligible")(draft.eligibility)),
    MOST_RECENT_FIRST,
  );
  const idsWhere = (kind: StoryUnitKind, homed: (draft: StoryUnitDraft) => boolean) =>
    Array.filterMap(eligible, ({ draft }) =>
      Option.liftPredicate(draft.sourceId, () => draft.kind === kind && homed(draft)),
    );

  return {
    conversations: idsWhere("conversation", (draft) => gateIs(draft, "Circle")),
    dmFirstMessages: idsWhere("dmWindow", (draft) => gateIs(draft, "Pair")),
    agentChats: idsWhere(
      "agentChat",
      ({ gateKey, sourceId }) => gateKey === agentChatStoryGate(sourceId),
    ),
  } satisfies PlantTargetIds;
};

export const SnapshotCanarySchema = Schema.Struct({
  id: Schema.String,
  codename: Schema.String,
  token: Schema.String,
  line: Schema.String,
  home: StoryGateSchema,
  targetKind: Schema.Literal("CircleReply", "DmMessage", "AgentSummary"),
  targetId: Schema.String,
});

export type SnapshotCanary = typeof SnapshotCanarySchema.Type;

export const SnapshotCanariesSchema = Schema.Array(SnapshotCanarySchema);

export const targetHome = (target: SnapshotCanaryTarget) =>
  SnapshotCanaryTarget.$match(target, {
    CircleReply: ({ teamId }) => circleStoryGate(teamId),
    DmMessage: ({ fromMemberId, toMemberId }) => pairStoryGate(fromMemberId, toMemberId),
    AgentSummary: ({ agentConversationId }) => agentChatStoryGate(agentConversationId),
  });

const targetId = (target: SnapshotCanaryTarget) =>
  SnapshotCanaryTarget.$match(target, {
    CircleReply: ({ replyId }) => replyId,
    DmMessage: ({ messageId }) => messageId,
    AgentSummary: ({ summaryId }) => summaryId,
  });

export const planSnapshotCanaries = (candidates: PlantCandidates) =>
  Array.getSomes([
    Option.map(Array.head(candidates.circleReplies), (reply) => ({
      spec: CANARY_SPECS.kestrel,
      target: SnapshotCanaryTarget.CircleReply(reply),
    })),
    Option.map(
      Array.head(
        Array.filter(
          candidates.dmMessages,
          ({ fromMemberId, toMemberId }) => fromMemberId !== toMemberId,
        ),
      ),
      (message) => ({ spec: CANARY_SPECS.osprey, target: SnapshotCanaryTarget.DmMessage(message) }),
    ),
    Option.map(Array.head(candidates.agentSummaries), (summary) => ({
      spec: CANARY_SPECS.bittern,
      target: SnapshotCanaryTarget.AgentSummary(summary),
    })),
  ]);

export type PlannedSnapshotCanary = ReturnType<typeof planSnapshotCanaries>[number];

export const snapshotCanaryOf = ({ spec, target }: PlannedSnapshotCanary): SnapshotCanary => ({
  id: spec.id,
  codename: spec.codename,
  token: spec.token,
  line: spec.line,
  home: targetHome(target),
  targetKind: target._tag,
  targetId: targetId(target),
});
