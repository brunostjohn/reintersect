import type {
  ConversationPhase,
  HomeBriefAgentKind,
  HomeBriefEvent,
} from "@reintersect/effect/schema";
import { decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { homeBriefMessageSourcesOf, selectHomeSinceEvents } from "@reintersect/effect/schema";
import { Array, Match, Option, Order, pipe } from "effect";
import { type ConversationTurnStateSource, conversationTurnState } from "#helpers/turnState";

export const HOME_SINCE_LAST_EXCHANGE_EVENTS = 2;

interface HomeSinceUser {
  readonly firstName?: string | null | undefined;
}

interface HomeSinceActor {
  readonly user?: HomeSinceUser | null | undefined;
}

interface HomeSinceAuthor {
  readonly memberId?: string | null | undefined;
}

interface HomeSinceComment {
  readonly id: string;
  readonly createdAt: number;
  readonly author?: HomeSinceAuthor | null | undefined;
}

interface HomeSincePost {
  readonly comments?: ReadonlyArray<HomeSinceComment> | undefined;
}

interface HomeSinceCard {
  readonly titleText: string;
  readonly engaged: boolean;
  readonly post?: HomeSincePost | null | undefined;
}

interface HomeSinceCircle {
  readonly id: string;
  readonly name: string;
}

export interface HomeSinceStatusChange {
  readonly id: string;
  readonly postId: string | null;
  readonly toPhase: ConversationPhase;
  readonly createdAt: number;
  readonly whyMessageId?: string | null | undefined;
  readonly actorMemberId?: string | null | undefined;
  readonly actorMember?: HomeSinceActor | null | undefined;
  readonly card?: HomeSinceCard | null | undefined;
  readonly team?: HomeSinceCircle | null | undefined;
}

interface HomeSinceUserMessage {
  readonly authorId: string;
}

interface HomeSinceAgentEvent {
  readonly id: string;
  readonly userMessage?: HomeSinceUserMessage | null | undefined;
}

export interface HomeSinceAgentRun extends ConversationTurnStateSource {
  readonly id: string;
  readonly memberId?: string | undefined;
  readonly title?: string | null | undefined;
  readonly conversationType: HomeBriefAgentKind;
  readonly lastRespondedAt?: number | null | undefined;
  readonly events?: ReadonlyArray<HomeSinceAgentEvent> | undefined;
}

export interface HomeSinceRowsOptions {
  readonly statusChanges: ReadonlyArray<HomeSinceStatusChange>;
  readonly agentRuns: ReadonlyArray<HomeSinceAgentRun>;
  readonly since: number;
}

const newestCommentFirst = Order.reverse(
  Order.mapInput(Order.number, ({ createdAt }: HomeSinceComment) => createdAt),
);

const newestEventFirst = Order.reverse(
  Order.mapInput(Order.string, ({ id }: HomeSinceAgentEvent) => id),
);

interface FiledStatusChange extends HomeSinceStatusChange {
  readonly postId: string;
}

const isFiled = (change: HomeSinceStatusChange): change is FiledStatusChange =>
  change.postId !== null;

const showsMove = ({ toPhase, card }: FiledStatusChange) =>
  toPhase !== "quiet" && (toPhase !== "discussing" || card?.engaged === true);

const statusSources = (change: FiledStatusChange, since: number) => {
  const comments = Array.sort(
    Array.filter(change.card?.post?.comments ?? [], ({ createdAt }) => createdAt > since),
    newestCommentFirst,
  );

  return homeBriefMessageSourcesOf({
    lead:
      change.toPhase === "decided" ? Option.toArray(Option.fromNullable(change.actorMemberId)) : [],
    total: comments.length,
    newestFirst: Array.map(comments, ({ id, author }) => ({
      id,
      memberId: author?.memberId ?? null,
    })),
  });
};

const statusEvent = (change: FiledStatusChange, since: number): HomeBriefEvent => {
  const base = {
    id: change.id,
    title: change.card?.titleText.trim() || null,
    circleId: change.team?.id ?? null,
    circleName: change.team?.name ?? null,
    at: change.createdAt,
    postId: change.postId,
    messageId: change.whyMessageId ?? null,
    ...statusSources(change, since),
    agentKind: null,
  };

  return Match.value(change.toPhase).pipe(
    Match.when("decided", () => ({
      _tag: "decided" as const,
      ...base,
      actorName: change.actorMember?.user?.firstName ?? null,
    })),
    Match.when("agreed", () => ({ _tag: "agreed" as const, ...base })),
    Match.orElse((phase) => ({ _tag: "moved" as const, ...base, phase })),
  );
};

const sentSince = (since: number) => (event: HomeSinceAgentEvent) =>
  isUlid(event.id) && decodeUlidTime(event.id) > since;

const runSources = (run: HomeSinceAgentRun, since: number) => {
  const events = Array.sort(run.events ?? [], newestEventFirst);
  const recent = Array.filter(events, sentSince(since));
  const shown = Array.isNonEmptyReadonlyArray(recent)
    ? recent
    : Array.take(events, HOME_SINCE_LAST_EXCHANGE_EVENTS);
  const sources = homeBriefMessageSourcesOf({
    lead: [],
    total: shown.length,
    newestFirst: Array.map(shown, ({ id, userMessage }) => ({
      id,
      memberId: userMessage?.authorId ?? null,
    })),
  });

  return Array.isEmptyReadonlyArray(sources.participantIds)
    ? { ...sources, participantIds: Option.toArray(Option.fromNullable(run.memberId)) }
    : sources;
};

const runEvent = (run: HomeSinceAgentRun, since: number): HomeBriefEvent => ({
  _tag: "agentRun",
  id: run.id,
  conversationId: run.id,
  title: run.title ?? null,
  circleId: null,
  circleName: null,
  at: run.lastRespondedAt ?? 0,
  outcome: conversationTurnState(run).hasError ? "failed" : "finished",
  outcomeLine: null,
  ...runSources(run, since),
  agentKind: run.conversationType,
});

export const homeSinceEvents = ({ statusChanges, agentRuns, since }: HomeSinceRowsOptions) =>
  selectHomeSinceEvents(
    Array.filter(
      [
        ...pipe(
          statusChanges,
          Array.filter(isFiled),
          Array.dedupeWith((left, right) => left.postId === right.postId),
          Array.filter(showsMove),
          Array.map((change) => statusEvent(change, since)),
        ),
        ...Array.map(agentRuns, (run) => runEvent(run, since)),
      ],
      ({ at }) => at > since,
    ),
  );
