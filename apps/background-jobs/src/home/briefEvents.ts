import type { HomeBriefEvent } from "@reintersect/effect/schema";
import type { ConversationPhase } from "@reintersect/effect/schema/circleChat";
import type { BriefSources } from "#home/briefSources";
import type { HomeBriefReader } from "#home/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { activitySubjectKey } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Match, Option, pipe } from "effect";
import { briefRunFailed, briefRunOutcomeLine } from "#home/briefOutcome";
import {
  loadAgentChatSources,
  loadCallParticipants,
  loadConversationSources,
} from "#home/briefSources";
import { briefCitationOf, loadStoryPhaseEvents } from "#home/briefStories";

export const BRIEF_STATUS_CHANGES_LIMIT = 80;

export const BRIEF_AGENT_RUNS_LIMIT = 20;

export const BRIEF_CALLS_LIMIT = 10;

export interface BriefWindowOptions {
  readonly memberId: string;
  readonly startedAt: Date;
  readonly endedAt: Date;
}

const readableCircle = (memberId: string) => ({
  teamMembers: { some: { memberId, disabled: false } },
});

const NO_MESSAGES: BriefSources = { participantIds: [], messageCount: 0, messageIds: [] };

const sourcesFor = (sources: HashMap.HashMap<string, BriefSources>, key: string) =>
  Option.getOrElse(HashMap.get(sources, key), () => NO_MESSAGES);

interface TellableChange {
  readonly toPhase: ConversationPhase;
  readonly card: { readonly engaged: boolean };
}

const isWorthTelling = ({ toPhase, card }: TellableChange) =>
  toPhase !== "quiet" && (toPhase !== "discussing" || card.engaged);

const statusChangeEvents = Effect.fn("home.brief.statusChangeEvents")(function* ({
  memberId,
  startedAt,
  endedAt,
}: BriefWindowOptions) {
  const db = yield* PrismaService;

  const changes = yield* db.conversationStatusChange.findMany({
    where: {
      createdAt: { gte: startedAt, lte: endedAt },
      team: readableCircle(memberId),
      postId: { not: null },
      toPhase: { not: "quiet" },
    },
    orderBy: { createdAt: "desc" },
    take: BRIEF_STATUS_CHANGES_LIMIT,
    select: {
      id: true,
      postId: true,
      toPhase: true,
      createdAt: true,
      whyMessageId: true,
      evidenceMessageIds: true,
      actorMemberId: true,
      actorMember: { select: { user: { select: { firstName: true } } } },
      card: {
        select: { titleText: true, engaged: true, team: { select: { id: true, name: true } } },
      },
    },
  });
  const latest = pipe(
    Array.filterMap(changes, ({ postId, card, ...change }) =>
      postId === null || card === null ? Option.none() : Option.some({ ...change, postId, card }),
    ),
    Array.dedupeWith((left, right) => left.postId === right.postId),
    Array.filter(isWorthTelling),
  );
  const sources = yield* loadConversationSources({
    startedAt,
    endedAt,
    requests: Array.map(latest, (change) => ({
      postId: change.postId,
      leadMemberId: change.toPhase === "decided" ? change.actorMemberId : null,
      evidenceMessageIds: Array.dedupe([
        ...change.evidenceMessageIds,
        ...Option.toArray(Option.fromNullable(change.whyMessageId)),
      ]),
    })),
  });

  return pipe(
    latest,
    Array.map((change): HomeBriefEvent => {
      const base = {
        id: change.id,
        title: change.card.titleText,
        circleId: change.card.team.id,
        circleName: change.card.team.name,
        at: change.createdAt.getTime(),
        postId: change.postId,
        messageId: change.whyMessageId,
        ...sourcesFor(sources, change.postId),
        agentKind: null,
      };

      return Match.value(change.toPhase).pipe(
        Match.when("decided", () => ({
          _tag: "decided" as const,
          ...base,
          actorName: change.actorMember?.user.firstName ?? null,
        })),
        Match.when("agreed", () => ({ _tag: "agreed" as const, ...base })),
        Match.orElse((phase) => ({ _tag: "moved" as const, ...base, phase })),
      );
    }),
  );
});

interface RunOutcomeOptions {
  readonly failed: boolean;
  readonly changed: boolean;
}

const runOutcome = ({ failed, changed }: RunOutcomeOptions) => {
  if (failed) return "failed" as const;

  return changed ? ("changes" as const) : ("finished" as const);
};

const agentRunEvents = Effect.fn("home.brief.agentRunEvents")(function* ({
  memberId,
  startedAt,
  endedAt,
}: BriefWindowOptions) {
  const db = yield* PrismaService;

  const conversations = yield* db.memberAgentConversation.findMany({
    where: {
      memberId,
      parentId: null,
      deletedAt: null,
      lastRespondedAt: { gte: startedAt, lte: endedAt },
    },
    orderBy: { lastRespondedAt: "desc" },
    take: BRIEF_AGENT_RUNS_LIMIT,
    select: {
      id: true,
      memberId: true,
      ...conversationTurnStateSelect,
      title: true,
      conversationType: true,
      lastRespondedAt: true,
      assistantMessages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { transcriptSummary: true },
      },
      summaries: {
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { summary: true },
      },
      codingSandbox: {
        select: {
          repositories: {
            orderBy: { updatedAt: "desc" },
            select: { owner: true, name: true, pullRequestNumber: true, pullRequestState: true },
          },
        },
      },
    },
  });

  const sources = yield* loadAgentChatSources({
    startedAt,
    endedAt,
    requests: Array.map(conversations, ({ id, memberId: ownerMemberId }) => ({
      conversationId: id,
      ownerMemberId,
    })),
  });

  return Array.map(conversations, (conversation): HomeBriefEvent => {
    const lastReply = Option.flatMapNullable(
      Array.head(conversation.assistantMessages),
      ({ transcriptSummary }) => transcriptSummary,
    );
    const changed = pipe(
      Option.flatMapNullable(lastReply, ({ fileChangeFingerprints }) => fileChangeFingerprints),
      Option.exists(Array.isNonEmptyReadonlyArray),
    );
    const facts = {
      hasError: conversationTurnState(conversation).hasError,
      summaries: conversation.summaries,
      codingSandbox: conversation.codingSandbox,
      declared: Option.getOrNull(Option.flatMapNullable(lastReply, ({ outcome }) => outcome)),
    };

    return {
      _tag: "agentRun",
      id: conversation.id,
      conversationId: conversation.id,
      title: conversation.title,
      circleId: null,
      circleName: null,
      at: conversation.lastRespondedAt?.getTime() ?? endedAt.getTime(),
      outcome: runOutcome({ failed: briefRunFailed(facts), changed }),
      outcomeLine: briefRunOutcomeLine(facts),
      ...sourcesFor(sources, conversation.id),
      agentKind: conversation.conversationType,
    };
  });
});

const recapEvents = Effect.fn("home.brief.recapEvents")(function* ({
  memberId,
  startedAt,
  endedAt,
}: BriefWindowOptions) {
  const db = yield* PrismaService;

  const calls = yield* db.call.findMany({
    where: {
      endedAt: { gte: startedAt, lte: endedAt },
      summary: { not: Prisma.DbNull },
      OR: [
        { team: readableCircle(memberId) },
        { dmMemberAId: memberId },
        { dmMemberBId: memberId },
      ],
    },
    orderBy: { endedAt: "desc" },
    take: BRIEF_CALLS_LIMIT,
    select: { id: true, title: true, endedAt: true, team: { select: { id: true, name: true } } },
  });
  const participants = yield* loadCallParticipants(Array.map(calls, ({ id }) => id));

  return Array.map(
    calls,
    (call): HomeBriefEvent => ({
      _tag: "recap",
      id: call.id,
      callId: call.id,
      title: call.title,
      circleId: call.team?.id ?? null,
      circleName: call.team?.name ?? null,
      at: call.endedAt?.getTime() ?? endedAt.getTime(),
      ...NO_MESSAGES,
      participantIds: Option.getOrElse(HashMap.get(participants, call.id), () => []),
      agentKind: null,
    }),
  );
});

const needsYouSubjectKeys = Effect.fn("home.brief.needsYouSubjects")(function* (memberId: string) {
  const db = yield* PrismaService;

  const items = yield* db.activityItem.findMany({
    where: { memberId, hasOpenRequest: true, deletedAt: null },
    select: { subjectKey: true },
  });

  return HashSet.fromIterable(Array.map(items, ({ subjectKey }) => subjectKey));
});

export interface HomeBriefEventsOptions {
  readonly reader: HomeBriefReader;
  readonly startedAt: Date;
  readonly endedAt: Date;
}

export const loadHomeBriefEvents = Effect.fn("home.brief.loadEvents")(function* ({
  reader,
  startedAt,
  endedAt,
}: HomeBriefEventsOptions) {
  const window = { memberId: reader.memberId, startedAt, endedAt };
  const { changes, runs, stories, recaps, needsYou } = yield* Effect.all(
    {
      changes: statusChangeEvents(window),
      runs: agentRunEvents(window),
      stories: loadStoryPhaseEvents({ reader, startedAt, endedAt }),
      recaps: recapEvents(window),
      needsYou: needsYouSubjectKeys(reader.memberId),
    },
    { concurrency: 5 },
  );

  return Array.filter([...runs, ...changes, ...stories, ...recaps], (event) => {
    const citation = briefCitationOf(event);

    return !HashSet.has(needsYou, activitySubjectKey(citation.kind, citation.id));
  });
});
