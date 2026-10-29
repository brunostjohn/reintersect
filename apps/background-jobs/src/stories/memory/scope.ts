import type { StoryMemoryPlacementOptions } from "./types.ts";
import { pairMemoryScope } from "@reintersect/agent-memory";
import { PrismaService, READABLE_SHARE_PERMISSIONS } from "@reintersect/database";
import {
  circleStoryGate,
  memberStoryGate,
  ParsedStoryGate,
  pairStoryGate,
  parseStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, Option } from "effect";
import { circleSealed, filterCovered } from "#stories/access/covers";
import { StoryMemoryPlacement } from "./types.ts";

interface ScopeOwner {
  readonly organizationId: string;
}

interface CirclePlacementOptions extends ScopeOwner {
  readonly teamId: string;
}

interface MemberPlacementOptions extends ScopeOwner {
  readonly memberId: string;
}

interface AgentChatPlacementOptions extends ScopeOwner {
  readonly agentConversationId: string;
}

interface GatedPlacementOptions extends ScopeOwner {
  readonly gate: StoryGate;
}

const audienceGate = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => Option.none<StoryGate>(),
    Gated: ({ gate }) => Option.some(gate),
  });

const memberPlacement = ({ organizationId, memberId }: MemberPlacementOptions) =>
  StoryMemoryPlacement.Placed({
    scope: { kind: "member", organizationId, memberId },
    readers: StoryAudience.Gated({ gate: memberStoryGate(memberId) }),
  });

const circlePlacement = Effect.fn("stories.memory.circlePlacement")(function* ({
  organizationId,
  teamId,
}: CirclePlacementOptions) {
  const sealed = yield* circleSealed({ organizationId, teamId });

  return sealed
    ? StoryMemoryPlacement.Skipped({ reason: "circleUnavailable" })
    : StoryMemoryPlacement.Placed({
        scope: { kind: "circle", organizationId, teamId },
        readers: StoryAudience.Gated({ gate: circleStoryGate(teamId) }),
      });
});

const agentChatPlacement = Effect.fn("stories.memory.agentChatPlacement")(function* ({
  organizationId,
  agentConversationId,
}: AgentChatPlacementOptions) {
  const db = yield* PrismaService;

  const chat = yield* db.memberAgentConversation.findFirst({
    where: { id: agentConversationId, organizationId, deletedAt: null, parentId: null },
    select: {
      memberId: true,
      sharedWithMembers: {
        where: { permission: { in: READABLE_SHARE_PERMISSIONS } },
        select: { memberId: true },
        take: 1,
      },
      sharedWithCircles: {
        where: { permission: { in: READABLE_SHARE_PERMISSIONS } },
        select: { teamId: true },
        take: 1,
      },
    },
  });

  return Option.match(Option.fromNullable(chat), {
    onNone: () => StoryMemoryPlacement.Skipped({ reason: "agentChatGone" }),
    onSome: ({ memberId, sharedWithMembers, sharedWithCircles }) =>
      Array.isEmptyReadonlyArray(sharedWithMembers) && Array.isEmptyReadonlyArray(sharedWithCircles)
        ? memberPlacement({ organizationId, memberId })
        : StoryMemoryPlacement.Skipped({ reason: "sharedAgentChat" }),
  });
});

const gatedPlacement = ({ organizationId, gate }: GatedPlacementOptions) =>
  ParsedStoryGate.$match(parseStoryGate(gate), {
    Circle: ({ teamId }) => circlePlacement({ organizationId, teamId }),
    Pair: ({ memberAId, memberBId }) =>
      Effect.succeed(
        StoryMemoryPlacement.Placed({
          scope: pairMemoryScope({ organizationId, memberIds: [memberAId, memberBId] }),
          readers: StoryAudience.Gated({ gate: pairStoryGate(memberAId, memberBId) }),
        }),
      ),
    Member: ({ memberId }) => Effect.succeed(memberPlacement({ organizationId, memberId })),
    AgentChat: ({ agentConversationId }) =>
      agentChatPlacement({ organizationId, agentConversationId }),
  });

export const storyMemoryPlacement = Effect.fn("stories.memory.placement")(function* ({
  organizationId,
  audience,
  steerGate,
}: StoryMemoryPlacementOptions) {
  const required = Array.dedupe(Array.getSomes([audienceGate(audience), steerGate]));
  const placement = yield* Option.match(
    Option.orElse(steerGate, () => audienceGate(audience)),
    {
      onNone: () =>
        Effect.succeed(
          StoryMemoryPlacement.Placed({
            scope: { kind: "workspace", organizationId },
            readers: StoryAudience.Workspace(),
          }),
        ),
      onSome: (gate) => gatedPlacement({ organizationId, gate }),
    },
  );

  if (StoryMemoryPlacement.$is("Skipped")(placement)) return placement;

  const readable = yield* Effect.if(Array.isNonEmptyReadonlyArray(required), {
    onTrue: () =>
      Effect.map(
        filterCovered({
          organizationId,
          audience: placement.readers,
          gates: Array.map(required, Option.some),
        }),
        (covered) => covered.length === required.length,
      ),
    onFalse: () => Effect.succeed(true),
  });

  return readable ? placement : StoryMemoryPlacement.Skipped({ reason: "unreadableScope" });
});
