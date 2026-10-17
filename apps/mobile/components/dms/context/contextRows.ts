import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type {
  DmJointDecisionRow,
  DmNextCallRow,
  DmPairMemoriesResult,
  DmSharedAgentChatRow,
  DmSharedCircleRow,
  DmWaitingConversationRow,
} from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { PromiseSource } from "./contextPromises";
import type {
  ContextAgentChat,
  ContextCall,
  ContextCircle,
  ContextCircleRef,
  ContextDecision,
  ContextMemory,
  ContextWaiting,
  DmContextSections,
  DmContextStatus,
  DmWaitingSide,
} from "./types";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import {
  agentConversationPath,
  callCardPath,
  circlePath,
  conversationPath,
  dmCallPath,
} from "@reintersect/effect/schema";
import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { Array, Option } from "effect";
import { callTitle } from "@/components/calls/callPeople";
import { contextPromises } from "./contextPromises";

export interface TeamSource extends ContextCircleRef {
  readonly slug: string;
}

export interface CircleSource extends Pick<DmSharedCircleRow, "id" | "name" | "slug" | "emoji"> {
  readonly connectPeer?: OwnConnectPeer | null | undefined;
}

export interface WaitingSource
  extends Pick<DmWaitingConversationRow, "id" | "titleText" | "titleSource" | "lastMessageAt"> {
  readonly team?: TeamSource | null | undefined;
  readonly members: ReadonlyArray<{ readonly memberId: string }>;
}

export interface DecisionSource
  extends Pick<DmJointDecisionRow, "id" | "postId" | "titleText" | "createdAt"> {
  readonly currentForPost?: { readonly team?: TeamSource | null | undefined } | null | undefined;
}

export type AgentChatSource = Pick<
  DmSharedAgentChatRow,
  "id" | "memberId" | "title" | "lastMessageAt"
>;

export interface CallSource
  extends Pick<DmNextCallRow, "id" | "status" | "title" | "scheduledFor" | "postId"> {
  readonly team?: TeamSource | null | undefined;
  readonly post?: { readonly title: unknown } | null | undefined;
}

export type MemorySource = Pick<DmPairMemoriesResult[number], "id" | "text">;

export interface ContextRows {
  readonly call: CallSource | undefined;
  readonly promises: ReadonlyArray<PromiseSource>;
  readonly waiting: ReadonlyArray<WaitingSource>;
  readonly decisions: ReadonlyArray<DecisionSource>;
  readonly agentChats: ReadonlyArray<AgentChatSource>;
  readonly circles: ReadonlyArray<CircleSource>;
  readonly memories: ReadonlyArray<MemorySource>;
}

export interface PairContext {
  readonly viewerId: string;
  readonly partnerId: string;
}

const circleRef = ({ name, emoji }: TeamSource): ContextCircleRef => ({ name, emoji });

const plainPostTitle = (title: unknown) =>
  plainTextFromContent(title as JSONContent | null | undefined).trim() ||
  m.common_labels_untitled_conversation();

export const contextCircle = ({ id, name, slug, emoji, connectPeer }: CircleSource) => {
  const counterpart = connectPeer ? (connectIdentity(connectPeer).counterpart ?? null) : null;

  return {
    id,
    name: counterpart?.displayName ?? name,
    emoji,
    counterpart,
    href: circlePath({ teamSlug: slug }),
  } satisfies ContextCircle;
};

export const waitingSideOf = (
  memberIds: ReadonlyArray<string>,
  { viewerId, partnerId }: PairContext,
): DmWaitingSide | null => {
  const viewer = Array.contains(memberIds, viewerId);
  const partner = Array.contains(memberIds, partnerId);

  if (viewer && partner) return "both";
  if (viewer) return "viewer";

  return partner ? "partner" : null;
};

export const contextWaiting = (row: WaitingSource, pair: PairContext) =>
  Option.all({
    team: Option.fromNullable(row.team),
    side: Option.fromNullable(
      waitingSideOf(
        Array.map(row.members, ({ memberId }) => memberId),
        pair,
      ),
    ),
  }).pipe(
    Option.map(
      ({ team, side }): ContextWaiting => ({
        id: row.id,
        title: row.titleText,
        machineTitle: row.titleSource === "machine",
        side,
        circle: circleRef(team),
        lastMessageAt: row.lastMessageAt,
        href: conversationPath({ postId: row.id, teamSlug: team.slug }),
      }),
    ),
  );

export const contextDecision = (row: DecisionSource) =>
  Option.map(
    Option.fromNullable(row.currentForPost?.team),
    (team): ContextDecision => ({
      id: row.id,
      title: row.titleText,
      circle: circleRef(team),
      decidedAt: row.createdAt,
      href: conversationPath({ postId: row.postId, teamSlug: team.slug }),
    }),
  );

export const contextAgentChat = (
  { id, memberId, title, lastMessageAt }: AgentChatSource,
  viewerId: string,
): ContextAgentChat => ({
  id,
  title,
  mine: memberId === viewerId,
  lastMessageAt,
  href: agentConversationPath({ conversationId: id }),
});

export const contextCall = (row: CallSource, partnerId: string): ContextCall => {
  const circleCall = Option.all({
    team: Option.fromNullable(row.team),
    postId: Option.fromNullable(row.postId),
  });

  return {
    id: row.id,
    live: row.status === "live",
    scheduledFor: row.scheduledFor,
    ...Option.match(circleCall, {
      onNone: () => ({
        title: row.title?.trim() || null,
        circle: null,
        href: dmCallPath({ personId: partnerId, callId: row.id }),
      }),
      onSome: ({ team, postId }) => ({
        title: callTitle(row.title, plainPostTitle(row.post?.title)),
        circle: circleRef(team),
        href: callCardPath({ callId: row.id, postId, teamSlug: team.slug }),
      }),
    }),
  };
};

export const contextMemory = ({ id, text }: MemorySource): ContextMemory => ({ id, text });

export const contextSections = (rows: ContextRows, pair: PairContext): DmContextSections => ({
  call: rows.call === undefined ? null : contextCall(rows.call, pair.partnerId),
  promises: contextPromises(rows.promises, {
    ...pair,
    circleSlugs: new Map(
      Array.map(rows.circles, ({ id, slug }): readonly [string, string] => [id, slug]),
    ),
  }),
  waiting: Array.filterMap(rows.waiting, (row) => contextWaiting(row, pair)),
  decisions: Array.filterMap(rows.decisions, contextDecision),
  agentChats: Array.map(rows.agentChats, (row) => contextAgentChat(row, pair.viewerId)),
  circles: Array.map(rows.circles, contextCircle),
  memories: Array.map(rows.memories, contextMemory),
});

export interface QuerySettle {
  readonly complete: boolean;
  readonly failed: boolean;
  readonly hasRows: boolean;
}

export const contextStatus = (queries: ReadonlyArray<QuerySettle>): DmContextStatus => {
  if (Array.some(queries, ({ failed }) => failed)) return "error";

  return Array.every(queries, ({ complete }) => complete) ||
    Array.some(queries, ({ hasRows }) => hasRows)
    ? "ready"
    : "loading";
};

export const isContextEmpty = ({
  call,
  promises,
  waiting,
  decisions,
  agentChats,
  circles,
  memories,
}: DmContextSections) =>
  call === null &&
  promises.length + waiting.length + decisions.length === 0 &&
  agentChats.length + circles.length + memories.length === 0;

export const CONTEXT_SECTION_LIMITS = {
  promises: 6,
  waiting: 5,
  decisions: 5,
  agentChats: 5,
  circles: 5,
  memory: 5,
} as const;

export const sectionOverflow = (count: number, limit: number | undefined) =>
  limit === undefined ? 0 : Math.max(0, count - limit);
