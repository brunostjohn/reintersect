import type { CallSummary } from "@reintersect/calls";
import type { Prisma } from "@reintersect/database/generatedClient";
import type { InstancePlan } from "./instancePlan";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls/versions";
import { isEventKind } from "@reintersect/chat-structuring/script";
import { deterministicUlid } from "@reintersect/database/ulid";
import { Array, HashMap, Option, pipe } from "effect";
import { postIds } from "./chatRows";
import { topMembers } from "./decisions";
import { visibleEvents } from "./messages";

export interface CallTopicPlan {
  readonly key: string;
  readonly summary: string;
  readonly agreed: boolean;
}

export interface CallPlan {
  readonly id: string;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly topics: Array.NonEmptyReadonlyArray<CallTopicPlan>;
}

const TOPIC_DELAY_MS = 5000;
const PARTICIPANT_LIMIT = 4;
const CITES = ["s1"];

export const scriptCalls = (plan: InstancePlan) => {
  const calls = Array.filter(visibleEvents(plan.context), isEventKind("call"));

  return Array.filterMap(
    Array.filter(calls, ({ state }) => state === "started"),
    (start) =>
      Option.gen(function* () {
        const end = yield* Array.findFirst(
          calls,
          (call) => call.callId === start.callId && call.state === "ended",
        );
        const topics = yield* Option.liftPredicate(end.topics, Array.isNonEmptyReadonlyArray);

        return {
          id: plan.context.id(`call:${start.callId}`),
          startedAt: plan.context.instance.startMs + start.atMs,
          endedAt: plan.context.instance.startMs + end.atMs,
          topics: Array.map(topics, ({ conversation, summary, agreed }) => ({
            key: conversation,
            summary,
            agreed,
          })),
        } satisfies CallPlan;
      }),
  );
};

const summaryOf = (plan: InstancePlan, call: CallPlan): CallSummary => {
  const titleOf = (key: string) =>
    pipe(
      Array.findFirst(plan.conversations, (conversation) => conversation.key === key),
      Option.map(({ card }) => card.titleText),
      Option.filter((title) => title !== ""),
      Option.getOrElse(() => "Discussion"),
    );
  const titles = Array.map(call.topics, ({ key }) => titleOf(key));

  return {
    schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
    headline: Array.headNonEmpty(titles).slice(0, 120),
    overview: { text: `Talked through ${titles.join(", ")}.`.slice(0, 600), cites: CITES },
    purposes: ["sync"],
    counterpart: null,
    nextSteps: [],
    topics: Array.map(call.topics, ({ key, summary, agreed }) => ({
      title: titleOf(key).slice(0, 80),
      purpose: "sync" as const,
      items: [
        agreed
          ? { _tag: "agreement" as const, text: summary.slice(0, 400), cites: CITES }
          : { _tag: "point" as const, text: summary.slice(0, 400), cites: CITES, details: [] },
      ],
    })),
  };
};

export const callRows = (plan: InstancePlan, call: CallPlan) => {
  const keyed = postIds(plan);
  const topics = Array.filterMap(call.topics, (topic, index) =>
    Option.map(HashMap.get(keyed, topic.key), (postId) => ({ ...topic, postId, index })),
  );

  return Option.map(Array.head(topics), (first) => {
    const conversations = Array.filter(plan.conversations, ({ key }) =>
      Array.some(topics, (topic) => topic.key === key),
    );
    const members = Array.take(
      Array.dedupe(Array.flatMap(conversations, topMembers)),
      PARTICIPANT_LIMIT,
    );
    const host = Option.getOrElse(Array.head(members), () => plan.context.organizerMemberId);
    const startedAt = new Date(call.startedAt);
    const endedAt = new Date(call.endedAt);
    const eventId = (label: string, atMs: number) => deterministicUlid(atMs, `${label}:${call.id}`);

    return {
      call: {
        id: call.id,
        organizationId: plan.context.organizationId,
        teamId: plan.context.teamId,
        postId: first.postId,
        createdById: host,
        status: "ended",
        scheduledFor: null,
        shareToken: `${call.id}share`,
        roomName: `${call.id}room`,
        startedAt,
        endedAt,
        endedById: host,
        endReason: "endedByMember",
        durationSeconds: Math.round((call.endedAt - call.startedAt) / 1000),
        lastMemberLeftAt: endedAt,
        processingStatus: "ready",
        summary: summaryOf(plan, call),
        summaryAt: endedAt,
        createdAt: startedAt,
        updatedAt: endedAt,
      } satisfies Prisma.CallCreateManyInput,
      participants: Array.map(
        members,
        (memberId) =>
          ({
            id: plan.context.id(`callparticipant:${call.id}:${memberId}`),
            callId: call.id,
            kind: "member",
            identity: `member:${memberId}`,
            memberId,
            actorId: memberId,
            present: false,
            firstJoinedAt: startedAt,
            lastJoinedAt: startedAt,
            lastLeftAt: endedAt,
            joinCount: 1,
            createdAt: startedAt,
          }) satisfies Prisma.CallParticipantCreateManyInput,
      ),
      entry: {
        id: eventId("call-entry", call.startedAt),
        teamId: plan.context.teamId,
        kind: "call",
        callId: call.id,
        createdAt: startedAt,
      } satisfies Prisma.CircleStreamEntryCreateManyInput,
      events: [
        {
          id: eventId("call-started", call.startedAt),
          kind: "callStarted",
          rootPostId: first.postId,
          sortPath: eventId("call-started", call.startedAt),
          callId: call.id,
          actorMemberId: host,
        },
        {
          id: eventId("call-ended", call.endedAt),
          kind: "callEnded",
          rootPostId: first.postId,
          sortPath: eventId("call-ended", call.endedAt),
          callId: call.id,
          actorMemberId: host,
        },
        ...Array.map(topics, ({ postId, index }) => {
          const id = eventId(`call-topic-${index}`, call.endedAt + TOPIC_DELAY_MS);

          return {
            id,
            kind: "callTopic" as const,
            rootPostId: postId,
            sortPath: id,
            callId: call.id,
            callTopicIndex: index,
          };
        }),
      ] satisfies ReadonlyArray<Prisma.TeamMessageBoardPostEventCreateManyInput>,
    };
  });
};
