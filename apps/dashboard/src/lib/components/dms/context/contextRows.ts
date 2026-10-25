import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type {
  DmJointDecisionRow,
  DmNextCallRow,
  DmPairMemoriesResult,
  DmPairStateResult,
  DmPromisesResult,
  DmSharedAgentChatRow,
  DmSharedCircleRow,
  DmWaitingConversationRow,
} from "@reintersect/zero";
import type { MemberSource } from "$lib/components/circleChat/rowSources";
import type {
  PromiseCitedRef,
  PromiseMachineSource,
} from "$lib/components/dms/promises/promiseMachine";
import type { ExternalPromiseSource } from "$lib/components/persons/types";
import type {
  ContextAgentChat,
  ContextCall,
  ContextCircle,
  ContextCircleRef,
  ContextDecision,
  ContextMemory,
  ContextPromise,
  ContextWaiting,
  DmContextSections,
  DmContextStatus,
  DmWaitingSide,
} from "./types";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import {
  agentConversationPath,
  callCardPath,
  chatMessagePath,
  circlePath,
  conversationPath,
  formatMessagePermalinkHash,
  personPath,
} from "@reintersect/effect/schema";
import { Array, Option, Order, pipe } from "effect";
import { dmCallHref } from "$lib/components/calls/callPaths";
import { callTitle, plainPostTitle } from "$lib/components/calls/callRecord";
import { memberAuthor } from "$lib/components/circleChat/rowLabels";
import { promiseHref } from "$lib/components/dms/promises/promiseHref";
import {
  canReopenPromise,
  promiseMachineChange,
} from "$lib/components/dms/promises/promiseMachine";
import { externalPromiseViews } from "$lib/components/persons/personCardView";

interface TeamSource extends ContextCircleRef {
  readonly slug: string;
}

export interface CircleSource extends Pick<DmSharedCircleRow, "id" | "name" | "slug" | "emoji"> {
  readonly connectPeer?: OwnConnectPeer | undefined;
}

export interface WaitingSource
  extends Pick<DmWaitingConversationRow, "id" | "titleText" | "titleSource" | "lastMessageAt"> {
  readonly team?: TeamSource | undefined;
  readonly members: ReadonlyArray<{ readonly memberId: string }>;
}

export interface DecisionSource
  extends Pick<DmJointDecisionRow, "id" | "postId" | "titleText" | "createdAt"> {
  readonly currentForPost?: { readonly team?: TeamSource | undefined } | undefined;
}

export type AgentChatSource = Pick<
  DmSharedAgentChatRow,
  "id" | "memberId" | "title" | "lastMessageAt"
>;

export interface CallSource
  extends Pick<DmNextCallRow, "id" | "status" | "title" | "scheduledFor" | "postId"> {
  readonly team?: TeamSource | undefined;
  readonly post?: { readonly title: unknown } | undefined;
}

type PromiseRow = DmPromisesResult[number];

export interface PromiseSource
  extends PromiseMachineSource,
    Pick<
      PromiseRow,
      "id" | "text" | "createdAt" | "source" | "callId" | "teamId" | "postId" | "probable"
    > {
  readonly owner?: MemberSource | undefined;
}

export type MemorySource = Pick<DmPairMemoriesResult[number], "id" | "text">;

export type PairStateSource = Pick<
  NonNullable<DmPairStateResult>,
  "waitingOnMemberIds" | "waitingEvidenceMessageIds" | "waitingSince" | "updatedAt"
>;

export interface ContextRows {
  readonly call: CallSource | undefined;
  readonly promises: ReadonlyArray<PromiseSource>;
  readonly externalPromises: ReadonlyArray<ExternalPromiseSource>;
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

export interface PromiseContext extends PairContext {
  readonly circleSlugs: ReadonlyMap<string, string>;
}

const circleRef = ({ name, emoji }: TeamSource): ContextCircleRef => ({ name, emoji });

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
        href: dmCallHref({ partnerMemberId: partnerId, callId: row.id }),
      }),
      onSome: ({ team, postId }) => ({
        title: callTitle(row, plainPostTitle(row.post?.title)),
        circle: circleRef(team),
        href: callCardPath({ callId: row.id, postId, teamSlug: team.slug }),
      }),
    }),
  };
};

const circleSlugOf = (teamId: string | null, { circleSlugs }: PromiseContext) =>
  Option.flatMap(Option.fromNullable(teamId), (id) => Option.fromNullable(circleSlugs.get(id)));

const citedLineHref = (cited: PromiseCitedRef, teamSlug: Option.Option<string>) =>
  cited.source === "dm"
    ? Option.some(
        `${personPath({ personId: cited.personId })}${formatMessagePermalinkHash(cited.messageId)}`,
      )
    : Option.map(teamSlug, (slug) =>
        chatMessagePath({ messageId: cited.messageId, teamSlug: slug }),
      );

const contextPromise = (row: PromiseSource, context: PromiseContext): ContextPromise => {
  const machine = promiseMachineChange(row, context.viewerId);

  return {
    id: row.id,
    text: row.text,
    owner: memberAuthor(row.owner, {
      memberId: row.ownerMemberId,
      viewerId: context.viewerId,
    }),
    mine: row.ownerMemberId === context.viewerId,
    dueAt: row.dueAt,
    href: promiseHref(row, {
      partnerId: context.partnerId,
      teamSlug: Option.getOrNull(circleSlugOf(row.teamId, context)),
    }),
    state: row.status === "done" || row.status === "dropped" ? row.status : "open",
    machine,
    citedHref: pipe(
      Option.fromNullable(machine?.cited),
      Option.flatMap((cited) => citedLineHref(cited, circleSlugOf(row.teamId, context))),
      Option.getOrNull,
    ),
    canReopen: canReopenPromise(row, context.viewerId),
    probable: row.probable,
  };
};

const BY_DUE = Order.mapInput(
  Order.number,
  ({ dueAt }: PromiseSource) => dueAt ?? Number.POSITIVE_INFINITY,
);

const BY_CREATED = Order.mapInput(Order.number, ({ createdAt }: PromiseSource) => createdAt);

export const contextPromises = (rows: ReadonlyArray<PromiseSource>, context: PromiseContext) =>
  pipe(
    rows,
    Array.sort(Order.combine(BY_DUE, BY_CREATED)),
    Array.map((row) => contextPromise(row, context)),
  );

export const contextMemory = ({ id, text }: MemorySource): ContextMemory => ({ id, text });

export const contextSections = (rows: ContextRows, pair: PairContext): DmContextSections => ({
  call: rows.call === undefined ? null : contextCall(rows.call, pair.partnerId),
  promises: contextPromises(rows.promises, {
    ...pair,
    circleSlugs: new Map(
      Array.map(rows.circles, ({ id, slug }): readonly [string, string] => [id, slug]),
    ),
  }),
  externalPromises: externalPromiseViews(rows.externalPromises),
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
  externalPromises,
  waiting,
  decisions,
  agentChats,
  circles,
  memories,
}: DmContextSections) =>
  call === null &&
  promises.length + externalPromises.length + waiting.length + decisions.length === 0 &&
  agentChats.length + circles.length + memories.length === 0;
