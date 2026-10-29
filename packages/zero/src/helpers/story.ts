import type { ExpressionBuilder, LiveSchema, Query } from "@reintersect/database/zero";
import type { SessionCtx, WithMemberId } from "./types";
import {
  ParsedStoryGate,
  parseStoryGate,
  STORY_UNGATED_KEY,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Option } from "effect";
import { accessibleNarrowedAgentConversation } from "./agentConversation";
import { activeWorkspace } from "./agentMemory";
import { hasAccess, hasNarrowedAccess } from "./team";

type BuilderSchema = LiveSchema;

export type StoryGatedTable =
  | "storySource"
  | "storyRevision"
  | "storyReaction"
  | "storyAgentRun"
  | "storyGuidance"
  | "storyActivityDay"
  | "storyMemoryFact";

interface StoryJoins {
  readonly hint: { readonly flip?: boolean };
  readonly teamAccess: typeof hasAccess;
}

const PLANNER_CHOOSES: StoryJoins = { hint: {}, teamAccess: hasAccess };

const PARENT_DRIVEN: StoryJoins = { hint: { flip: false }, teamAccess: hasNarrowedAccess };

const inStoryAudience =
  (ctx: SessionCtx, { hint, teamAccess }: StoryJoins) =>
  ({ and, cmp, exists, or }: ExpressionBuilder<"story", BuilderSchema>) =>
    or(
      cmp("audienceKind", "=", "workspace"),
      and(cmp("audienceKind", "=", "circle"), exists("audienceTeam", teamAccess(ctx), hint)),
      and(
        cmp("audienceKind", "=", "pair"),
        or(
          and(cmp("audiencePairAId", "=", ctx.memberId), cmp("audiencePairBId", "IS NOT", null)),
          and(cmp("audiencePairAId", "IS NOT", null), cmp("audiencePairBId", "=", ctx.memberId)),
        ),
      ),
      and(
        cmp("audienceKind", "=", "agentChat"),
        exists(
          "audienceAgentConversation",
          (chat) =>
            accessibleNarrowedAgentConversation(ctx)(chat.where("organizationId", "=", ctx.orgId)),
          hint,
        ),
      ),
      and(cmp("audienceKind", "=", "member"), cmp("audienceMemberId", "=", ctx.memberId)),
    );

const visibleWhileComposing =
  (ctx: SessionCtx) =>
  ({ cmp, or }: ExpressionBuilder<"story", BuilderSchema>) =>
    or(cmp("composeState", "IS", null), cmp("composeRequestedByMemberId", "=", ctx.memberId));

const readableStoryWith =
  (ctx: SessionCtx, joins: StoryJoins) =>
  <TReturn, TPinned extends string = never>(q: Query<"story", BuilderSchema, TReturn, TPinned>) =>
    q
      .where("organizationId", "=", ctx.orgId)
      .whereExists("organization", activeWorkspace(ctx), { scalar: true })
      .where(visibleWhileComposing(ctx))
      .where(inStoryAudience(ctx, joins));

export const readableStory = (ctx: SessionCtx) => readableStoryWith(ctx, PLANNER_CHOOSES);

export const readableNarrowedStory = (ctx: SessionCtx) => readableStoryWith(ctx, PARENT_DRIVEN);

export const passesStoryGate =
  (ctx: WithMemberId) =>
  ({ and, cmp, exists, or }: ExpressionBuilder<StoryGatedTable, BuilderSchema>) =>
    or(
      cmp("gateKind", "=", "story"),
      and(
        cmp("gateKind", "=", "circle"),
        exists("gateTeam", hasNarrowedAccess(ctx), PARENT_DRIVEN.hint),
      ),
      and(
        cmp("gateKind", "=", "pair"),
        or(cmp("gatePairAId", "=", ctx.memberId), cmp("gatePairBId", "=", ctx.memberId)),
      ),
      and(
        cmp("gateKind", "=", "agentChat"),
        exists(
          "gateAgentConversation",
          accessibleNarrowedAgentConversation(ctx),
          PARENT_DRIVEN.hint,
        ),
      ),
      and(cmp("gateKind", "=", "member"), cmp("gateMemberId", "=", ctx.memberId)),
    );

export const readableStoryRow =
  (ctx: SessionCtx) => (conditions: ExpressionBuilder<StoryGatedTable, BuilderSchema>) =>
    conditions.and(
      conditions.exists("story", readableNarrowedStory(ctx), PARENT_DRIVEN.hint),
      passesStoryGate(ctx)(conditions),
    );

const NO_GATE_IDS = {
  gateTeamId: null,
  gateAgentConversationId: null,
  gatePairAId: null,
  gatePairBId: null,
  gateMemberId: null,
};

export const gateColumns = (gate: StoryGate | null) =>
  Option.match(Option.fromNullable(gate), {
    onNone: () => ({ ...NO_GATE_IDS, gateKind: "story" as const, gateKey: STORY_UNGATED_KEY }),
    onSome: (storyGate) => ({
      ...NO_GATE_IDS,
      gateKey: storyGate,
      ...ParsedStoryGate.$match(parseStoryGate(storyGate), {
        Circle: ({ teamId }) => ({ gateKind: "circle" as const, gateTeamId: teamId }),
        Pair: ({ memberAId, memberBId }) => ({
          gateKind: "pair" as const,
          gatePairAId: memberAId,
          gatePairBId: memberBId,
        }),
        AgentChat: ({ agentConversationId }) => ({
          gateKind: "agentChat" as const,
          gateAgentConversationId: agentConversationId,
        }),
        Member: ({ memberId }) => ({ gateKind: "member" as const, gateMemberId: memberId }),
      }),
    }),
  });
