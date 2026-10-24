import type { CandidateCard, ChatMessage } from "@reintersect/chat-structuring/contract";
import type { Placement } from "@reintersect/chat-structuring/rules";
import type { CircleAgentLevel } from "@reintersect/effect/schema";
import type { CircleScope } from "#circleChat/types";
import { effectiveCircleAgentLevel } from "@reintersect/effect/schema";
import { Option } from "effect";

export const BASE_MS = Date.parse("2026-10-10T09:00:00.000Z");

export const minutesAfter = (minutes: number) => new Date(BASE_MS + minutes * 60_000).toISOString();

export interface ChatMessageFixture extends Partial<ChatMessage> {
  readonly id: string;
}

export const chatMessage = ({ id, ...overrides }: ChatMessageFixture): ChatMessage => ({
  id,
  authorId: "maya",
  authorKind: "member",
  createdAt: minutesAfter(0),
  text: `message ${id}`,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...overrides,
});

export interface CardFixture extends Partial<CandidateCard> {
  readonly id: string;
}

export const candidateCard = ({ id, ...overrides }: CardFixture): CandidateCard => ({
  id,
  title: `Conversation ${id}`,
  line: "",
  status: "discussing",
  explicit: false,
  participants: [],
  openQuestions: [],
  waitingOn: [],
  references: [],
  lastMessages: [],
  messageCount: 1,
  lastActivityAt: minutesAfter(0),
  candidateSource: "live",
  ...overrides,
});

export interface PlacementFixture extends Partial<Placement> {
  readonly messageId: string;
  readonly conversation: string;
}

export const placement = (fixture: PlacementFixture): Placement => ({
  confidence: 0.9,
  provisional: false,
  pinned: false,
  overridable: false,
  source: "frontier",
  batch: Option.none(),
  ...fixture,
});

export interface CircleScopeFixture extends Partial<Omit<CircleScope, "level">> {
  readonly teamId: string;
  readonly organizationId: string;
  readonly agentLevel?: CircleAgentLevel;
}

export const circleScope = ({
  teamId,
  organizationId,
  kind = "chat",
  visibility = "public",
  external = false,
  connected = false,
  agentLevel,
}: CircleScopeFixture): CircleScope => ({
  teamId,
  organizationId,
  kind,
  visibility,
  external,
  connected,
  level: effectiveCircleAgentLevel({
    stored: agentLevel ?? null,
    visibility,
    external,
    connected,
  }),
});
