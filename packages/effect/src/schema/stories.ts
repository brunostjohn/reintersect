import { Data, Match, Option, pipe, Schema } from "effect";

export const STORY_GATE_KINDS = ["circle", "pair", "agentChat", "member"] as const;

export const StoryGateKindSchema = Schema.Literal(...STORY_GATE_KINDS);

export type StoryGateKind = typeof StoryGateKindSchema.Type;

export const StoryGateSchema = Schema.String.pipe(
  Schema.pattern(/^(?:(?:circle|agentChat|member):[\w-]+|pair:[\w-]+:[\w-]+)$/),
  Schema.filter(
    (gate) => {
      const [kind, memberAId, memberBId] = gate.split(":");

      return kind !== "pair" || memberAId < memberBId;
    },
    { message: () => "A pair gate lists two different member ids in ascending order" },
  ),
  Schema.brand("StoryGate"),
  Schema.annotations({
    identifier: "StoryGate",
    description:
      "Who can see a piece of story content: circle:<teamId>, pair:<memberA>:<memberB> with the ids in order, agentChat:<agentConversationId> or member:<memberId>.",
  }),
);

export type StoryGate = typeof StoryGateSchema.Type;

export type ParsedStoryGate = Data.TaggedEnum<{
  Circle: { readonly teamId: string };
  Pair: { readonly memberAId: string; readonly memberBId: string };
  AgentChat: { readonly agentConversationId: string };
  Member: { readonly memberId: string };
}>;

export const ParsedStoryGate = Data.taggedEnum<ParsedStoryGate>();

export const parseStoryGate = (gate: StoryGate) => {
  const [kind, id, pairedId] = gate.split(":");

  return Match.value(kind).pipe(
    Match.when("circle", () => ParsedStoryGate.Circle({ teamId: id })),
    Match.when("pair", () => ParsedStoryGate.Pair({ memberAId: id, memberBId: pairedId })),
    Match.when("agentChat", () => ParsedStoryGate.AgentChat({ agentConversationId: id })),
    Match.when("member", () => ParsedStoryGate.Member({ memberId: id })),
    Match.orElseAbsurd,
  );
};

export const decodeStoryGate = (input: string) =>
  pipe(Schema.decodeOption(StoryGateSchema)(input), Option.map(parseStoryGate));

export const formatStoryGate = (parsed: ParsedStoryGate) =>
  StoryGateSchema.make(
    ParsedStoryGate.$match(parsed, {
      Circle: ({ teamId }) => `circle:${teamId}`,
      Pair: ({ memberAId, memberBId }) =>
        memberAId < memberBId ? `pair:${memberAId}:${memberBId}` : `pair:${memberBId}:${memberAId}`,
      AgentChat: ({ agentConversationId }) => `agentChat:${agentConversationId}`,
      Member: ({ memberId }) => `member:${memberId}`,
    }),
  );

export const circleStoryGate = (teamId: string) =>
  formatStoryGate(ParsedStoryGate.Circle({ teamId }));

export const agentChatStoryGate = (agentConversationId: string) =>
  formatStoryGate(ParsedStoryGate.AgentChat({ agentConversationId }));

export const memberStoryGate = (memberId: string) =>
  formatStoryGate(ParsedStoryGate.Member({ memberId }));

export const pairStoryGate = (memberA: string, memberB: string) =>
  memberA === memberB
    ? memberStoryGate(memberA)
    : formatStoryGate(ParsedStoryGate.Pair({ memberAId: memberA, memberBId: memberB }));

export const STORY_UNGATED_KEY = "story";

export const STORY_ROW_GATE_KINDS = [STORY_UNGATED_KEY, ...STORY_GATE_KINDS] as const;

export const StoryRowGateKindSchema = Schema.Literal(...STORY_ROW_GATE_KINDS);

export type StoryRowGateKind = typeof StoryRowGateKindSchema.Type;

export const STORY_AUDIENCE_KINDS = ["workspace", ...STORY_GATE_KINDS] as const;

export const StoryAudienceKindSchema = Schema.Literal(...STORY_AUDIENCE_KINDS);

export type StoryAudienceKind = typeof StoryAudienceKindSchema.Type;

export type StoryAudience = Data.TaggedEnum<{
  Workspace: Record<never, never>;
  Gated: { readonly gate: StoryGate };
}>;

export const StoryAudience = Data.taggedEnum<StoryAudience>();

export const storyAudienceKind = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => "workspace" as const,
    Gated: ({ gate }) =>
      Match.value(parseStoryGate(gate)).pipe(
        Match.tag("Circle", () => "circle" as const),
        Match.tag("Pair", () => "pair" as const),
        Match.tag("AgentChat", () => "agentChat" as const),
        Match.tag("Member", () => "member" as const),
        Match.exhaustive,
      ),
  });

export const STORY_PHASES = ["discussing", "waiting", "doing", "done", "quiet"] as const;

export const StoryPhaseSchema = Schema.Literal(...STORY_PHASES);

export type StoryPhase = typeof StoryPhaseSchema.Type;

export const STORY_PHASE_RANK: Readonly<Record<StoryPhase, number>> = {
  waiting: 4,
  doing: 3,
  discussing: 2,
  quiet: 1,
  done: 0,
};

export const STORY_SOURCE_KINDS = [
  "conversation",
  "call",
  "decision",
  "agentChat",
  "dmWindow",
  "codingSession",
] as const;

export const StorySourceKindSchema = Schema.Literal(...STORY_SOURCE_KINDS);

export type StorySourceKind = typeof StorySourceKindSchema.Type;

export const conversationSourceKey = (postId: string) => `conv:${postId}`;

export const callSourceKey = (callId: string) => `call:${callId}`;

export const decisionSourceKey = (decisionId: string) => `decision:${decisionId}`;

export const agentChatSourceKey = (agentConversationId: string) => `agent:${agentConversationId}`;

export const codingSessionSourceKey = (sessionId: string) => `coding:${sessionId}`;

export const dmPairSourceKeyPrefix = (memberId: string, otherMemberId: string) =>
  memberId < otherMemberId
    ? `dm:${memberId}:${otherMemberId}:`
    : `dm:${otherMemberId}:${memberId}:`;

export interface DmWindowSourceKeyOptions {
  readonly memberId: string;
  readonly otherMemberId: string;
  readonly firstMessageId: string;
}

export const dmWindowSourceKey = ({
  memberId,
  otherMemberId,
  firstMessageId,
}: DmWindowSourceKeyOptions) =>
  `${dmPairSourceKeyPrefix(memberId, otherMemberId)}${firstMessageId}`;

export const STORY_SOURCE_STATES = ["active", "removed", "gone"] as const;

export const StorySourceStateSchema = Schema.Literal(...STORY_SOURCE_STATES);

export type StorySourceState = typeof StorySourceStateSchema.Type;

export const STORY_ASSIGNED_RULES = [
  "explicit",
  "similar",
  "judge",
  "cluster",
  "person",
  "derived",
  "requested",
] as const;

export const StoryAssignedRuleSchema = Schema.Literal(...STORY_ASSIGNED_RULES);

export type StoryAssignedRule = typeof StoryAssignedRuleSchema.Type;

export const STORY_COMPOSE_STATES = ["finding", "writing", "empty", "failed"] as const;

export const StoryComposeStateSchema = Schema.Literal(...STORY_COMPOSE_STATES);

export type StoryComposeState = typeof StoryComposeStateSchema.Type;

export const STORY_COMPOSE_FAILURES = ["stories_off", "no_match", "model_failed"] as const;

export const StoryComposeFailureSchema = Schema.Literal(...STORY_COMPOSE_FAILURES);

export type StoryComposeFailure = typeof StoryComposeFailureSchema.Type;

export const STORY_ACTOR_KINDS = ["agent", "person"] as const;

export const StoryActorKindSchema = Schema.Literal(...STORY_ACTOR_KINDS);

export type StoryActorKind = typeof StoryActorKindSchema.Type;

export const STORY_AGENT_RUN_KINDS = ["prompt", "steer"] as const;

export const StoryAgentRunKindSchema = Schema.Literal(...STORY_AGENT_RUN_KINDS);

export type StoryAgentRunKind = typeof StoryAgentRunKindSchema.Type;

export const STORY_AGENT_RUN_STATES = [
  "queued",
  "gathering",
  "streaming",
  "applied",
  "empty",
  "failed",
  "undone",
  "undoConflict",
  "superseded",
] as const;

export const StoryAgentRunStateSchema = Schema.Literal(...STORY_AGENT_RUN_STATES);

export type StoryAgentRunState = typeof StoryAgentRunStateSchema.Type;

export const STORY_GUIDANCE_KINDS = ["instruction", "preference", "fact"] as const;

export const StoryGuidanceKindSchema = Schema.Literal(...STORY_GUIDANCE_KINDS);

export type StoryGuidanceKind = typeof StoryGuidanceKindSchema.Type;

export const STORY_STEER_KINDS = [
  "edit",
  "highlight",
  "prompt",
  "sourceAdded",
  "sourceRemoved",
  "merge",
  "split",
  "rename",
  "dismiss",
  "restore",
  "statusSet",
  "guidanceEdit",
  "gateChanged",
] as const;

export const StorySteerKindSchema = Schema.Literal(...STORY_STEER_KINDS);

export type StorySteerKind = typeof StorySteerKindSchema.Type;

export const STORY_CORRECTION_KINDS = [
  "merge",
  "split",
  "rename",
  "addSource",
  "removeSource",
  "dismiss",
  "restore",
  "statusSet",
] as const;

export const StoryCorrectionKindSchema = Schema.Literal(...STORY_CORRECTION_KINDS);

export type StoryCorrectionKind = typeof StoryCorrectionKindSchema.Type;

export const STORY_REVISION_REASONS = [
  "created",
  "scheduled",
  "urgent",
  "manual",
  "correction",
  "distill",
  "agentPrompt",
  "steer",
  "edit",
  "merge",
] as const;

export const StoryRevisionReasonSchema = Schema.Literal(...STORY_REVISION_REASONS);

export type StoryRevisionReason = typeof StoryRevisionReasonSchema.Type;

export const STORY_MOMENT_KINDS = ["decision", "agreed", "call"] as const;

export const StoryMomentKindSchema = Schema.Literal(...STORY_MOMENT_KINDS);

export type StoryMomentKind = typeof StoryMomentKindSchema.Type;

export const STORY_LIVE_KINDS = [
  "conversations",
  "decisions",
  "people",
  "activity",
  "settled",
] as const;

export const StoryLiveKindSchema = Schema.Literal(...STORY_LIVE_KINDS);

export type StoryLiveKind = typeof StoryLiveKindSchema.Type;

export const STORY_REGION_KINDS = ["now", "history"] as const;

export const StoryRegionKindSchema = Schema.Literal(...STORY_REGION_KINDS);

export type StoryRegionKind = typeof StoryRegionKindSchema.Type;

export const STORY_BLOCK_OWNERS = ["writer", "requested", "person"] as const;

export const StoryBlockOwnerSchema = Schema.Literal(...STORY_BLOCK_OWNERS);

export type StoryBlockOwner = typeof StoryBlockOwnerSchema.Type;

export const STORY_BRIEF_SOURCE_KINDS = [
  "story",
  "conversation",
  "decision",
  "call",
  "agentChat",
] as const;

export const StoryBriefSourceKindSchema = Schema.Literal(...STORY_BRIEF_SOURCE_KINDS);

export type StoryBriefSourceKind = typeof StoryBriefSourceKindSchema.Type;

export const STORY_BRIEF_SECTIONS = ["direction", "converging", "waiting", "next"] as const;

export const StoryBriefSectionSchema = Schema.Literal(...STORY_BRIEF_SECTIONS);

export type StoryBriefSection = typeof StoryBriefSectionSchema.Type;

export const STORY_BRIEF_SECTION_MAX_SENTENCES = 3;

export const STORY_BRIEF_MAX_SENTENCES =
  STORY_BRIEF_SECTIONS.length * STORY_BRIEF_SECTION_MAX_SENTENCES;

export const STORY_BRIEF_MAX_STORIES = 12;

export const StoryBriefSentenceSchema = Schema.Struct({
  section: StoryBriefSectionSchema,
  text: Schema.String.pipe(Schema.maxLength(400)),
  storyIds: Schema.Array(Schema.String).pipe(Schema.maxItems(3)),
  sources: Schema.Array(
    Schema.Struct({ kind: StoryBriefSourceKindSchema, id: Schema.String }),
  ).pipe(Schema.maxItems(5)),
  gates: Schema.Array(StoryGateSchema),
  accessGates: Schema.Array(StoryGateSchema),
});

export type StoryBriefSentence = typeof StoryBriefSentenceSchema.Type;

export const StoryBriefSentencesSchema = Schema.Array(StoryBriefSentenceSchema).pipe(
  Schema.maxItems(STORY_BRIEF_MAX_SENTENCES),
);

export const StoryCitationRefSchema = Schema.Struct({
  kind: Schema.Literal(
    "message",
    "reply",
    "chatMessage",
    "dmMessage",
    "decision",
    "call",
    "agentMessage",
    "conversation",
    "codingSession",
  ),
  id: Schema.String,
});

export type StoryCitationRef = typeof StoryCitationRefSchema.Type;

export const StoryCitationRefsSchema = Schema.Array(StoryCitationRefSchema).pipe(
  Schema.maxItems(8),
);

export const STORY_ACCESS_CHANNEL = "reintersect::collab::access";

export const StoryAccessChangeSchema = Schema.Union(
  Schema.TaggedStruct("member", { memberId: Schema.NonEmptyString }),
  Schema.TaggedStruct("team", { teamId: Schema.NonEmptyString }),
  Schema.TaggedStruct("agentChat", { agentConversationId: Schema.NonEmptyString }),
  Schema.TaggedStruct("story", { storyId: Schema.NonEmptyString }),
);

export type StoryAccessChange = typeof StoryAccessChangeSchema.Type;

export const StoryAccessChangeJsonSchema = Schema.parseJson(StoryAccessChangeSchema);
