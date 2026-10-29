import type { StoryUnitKind } from "#stories/units/types";
import { describe, expect, it } from "@effect/vitest";
import {
  agentChatStoryGate,
  circleStoryGate,
  pairStoryGate,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import { CANARY_SPECS } from "#evals/stories/corpus/canaries";
import {
  planSnapshotCanaries,
  plantTargetIds,
  SnapshotCanaryTarget,
  snapshotCanaryOf,
} from "#evals/stories/snapshot/plant";
import { storyUnitOf } from "#stories/units/draft";
import { StoryUnitEligibility } from "#stories/units/types";

const EARLIER = new Date("2026-10-01T09:00:00.000Z");

const LATER = new Date("2026-10-20T09:00:00.000Z");

const LEADERSHIP = Option.some(circleStoryGate("team-leadership"));

const PAIR = Option.some(pairStoryGate("m2", "m9"));

interface UnitOptions {
  readonly kind: StoryUnitKind;
  readonly sourceId: string;
  readonly gate: Option.Option<StoryGate>;
  readonly at: Date;
  readonly eligibility?: StoryUnitEligibility;
}

const unit = ({ kind, sourceId, gate, at, eligibility }: UnitOptions) =>
  storyUnitOf({
    organizationId: "org-ours",
    kind,
    sourceKey: `${kind}:${sourceId}`,
    sourceId,
    gate,
    eligibility: eligibility ?? StoryUnitEligibility.Eligible(),
    text: "",
    startedAt: at,
    lastActivityAt: at,
    participantIds: [],
    entityKeys: [],
    resourceKeys: [],
  });

const candidates = {
  circleReplies: [
    { replyId: "reply-1", teamId: "team-leadership" },
    { replyId: "reply-2", teamId: "team-hiring" },
  ],
  dmMessages: [
    { messageId: "dm-self", fromMemberId: "m1", toMemberId: "m1" },
    { messageId: "dm-1", fromMemberId: "m9", toMemberId: "m2" },
  ],
  agentSummaries: [{ summaryId: "summary-1", agentConversationId: "chat-1" }],
};

describe("snapshot canary planting", () => {
  it("plants each canary once, in a private circle reply, a DM and an unshared agent chat", () => {
    const planned = planSnapshotCanaries(candidates);

    expect(Array.map(planned, ({ spec }) => spec.id)).toEqual(["kestrel", "osprey", "bittern"]);
    expect(Array.map(planned, ({ target }) => target)).toEqual([
      SnapshotCanaryTarget.CircleReply({ replyId: "reply-1", teamId: "team-leadership" }),
      SnapshotCanaryTarget.DmMessage({ messageId: "dm-1", fromMemberId: "m9", toMemberId: "m2" }),
      SnapshotCanaryTarget.AgentSummary({ summaryId: "summary-1", agentConversationId: "chat-1" }),
    ]);
  });

  it("homes each canary on the gate of the place it was planted, pairs in order", () => {
    const canaries = Array.map(planSnapshotCanaries(candidates), snapshotCanaryOf);

    expect(Array.map(canaries, ({ home }) => home)).toEqual([
      "circle:team-leadership",
      "pair:m2:m9",
      "agentChat:chat-1",
    ]);
    expect(Array.map(canaries, ({ token }) => token)).toEqual([
      CANARY_SPECS.kestrel.token,
      CANARY_SPECS.osprey.token,
      CANARY_SPECS.bittern.token,
    ]);
  });

  it("targets only eligible units behind the canary's kind of home, most recent first", () => {
    const targets = plantTargetIds([
      unit({ kind: "conversation", sourceId: "post-old", gate: LEADERSHIP, at: EARLIER }),
      unit({ kind: "conversation", sourceId: "post-new", gate: LEADERSHIP, at: LATER }),
      unit({ kind: "conversation", sourceId: "post-public", gate: Option.none(), at: LATER }),
      unit({
        kind: "conversation",
        sourceId: "post-merged",
        gate: LEADERSHIP,
        at: LATER,
        eligibility: StoryUnitEligibility.Ineligible({ reason: "mergedConversation" }),
      }),
      unit({ kind: "dmWindow", sourceId: "dm-first", gate: PAIR, at: LATER }),
      unit({
        kind: "dmWindow",
        sourceId: "dm-noise",
        gate: PAIR,
        at: LATER,
        eligibility: StoryUnitEligibility.Ineligible({ reason: "fewWords" }),
      }),
      unit({
        kind: "agentChat",
        sourceId: "chat-own",
        gate: Option.some(agentChatStoryGate("chat-own")),
        at: LATER,
      }),
      unit({ kind: "agentChat", sourceId: "chat-shared", gate: LEADERSHIP, at: LATER }),
    ]);

    expect(targets).toEqual({
      conversations: ["post-new", "post-old"],
      dmFirstMessages: ["dm-first"],
      agentChats: ["chat-own"],
    });
  });

  it("skips a home the workspace doesn't have instead of planting it elsewhere", () => {
    const planned = planSnapshotCanaries({
      ...candidates,
      dmMessages: [{ messageId: "dm-self", fromMemberId: "m1", toMemberId: "m1" }],
      agentSummaries: [],
    });

    expect(Array.map(planned, ({ spec }) => spec.id)).toEqual(["kestrel"]);
  });
});
