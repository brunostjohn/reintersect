import type { MemorySubject } from "@reintersect/agent-memory";
import type { CallSummaryHandles } from "@reintersect/calls";
import type { Call, TeamMessageBoardPost } from "@reintersect/database/generatedClient";
import type { Paid } from "#middleware/index";
import type { CallContext, CallContextLastCall, SearchSettled } from "#schema/index";
import type { SourceLinkRow } from "#searchAnswer/citations";
import { MEMORY_SOURCE_LINK_SELECT } from "@reintersect/agent-memory";
import { CallSummarySchema, resolveSummaryHandles } from "@reintersect/calls";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import {
  callLiveTopicsKey,
  circleCallOf,
  findLastCall,
  loadCallForMember,
} from "@reintersect/effect/calls";
import { CallTopicsWire, getCallRecapPermalink } from "@reintersect/effect/schema";
import { AnalyticsService, RedisClientService } from "@reintersect/effect/services";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Array, Clock, Effect, HashMap, Option, pipe, Schema } from "effect";
import { memoryExtrasEnabled } from "#memoryExtrasFlag";
import { SEARCH_ANSWER_QUERY_MAX_LENGTH } from "#schema/index";
import { readableSourceWhere, sourceCitation } from "#searchAnswer/citations";
import { settledFor } from "#searchAnswer/settled";
import { callRelatedFor } from "./contextRelated";

const OPEN_COMMITMENT_LIMIT = 8;
const CALL_CONTEXT_LINK_SOURCE = "citation";

const EMPTY_SETTLED: SearchSettled = { decisions: [], owners: [] };

const EMPTY_CALL_CONTEXT: CallContext = {
  settled: EMPTY_SETTLED,
  open: [],
  lastCall: null,
  topics: [],
  related: [],
};

const StoredTopicsSchema = Schema.parseJson(CallTopicsWire);

type CallContextAuth = Pick<Paid, "member" | "org" | "user" | "session">;

const plainText = (type: "title" | "posts", content: TeamMessageBoardPost["title"]) =>
  convertToPlainText(type, content).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.succeed("")),
  );

interface ConversationSettledOptions {
  readonly auth: CallContextAuth;
  readonly post: Pick<TeamMessageBoardPost, "title" | "content" | "aiGeneratedTitle">;
}

const conversationSettled = Effect.fn("calls.context.settled")(
  function* ({ auth, post }: ConversationSettledOptions) {
    const title = yield* plainText("title", post.title);
    const body = yield* plainText("posts", post.content);
    const query = [title || (post.aiGeneratedTitle ?? ""), body]
      .join("\n")
      .trim()
      .slice(0, SEARCH_ANSWER_QUERY_MAX_LENGTH);

    if (query === "") return EMPTY_SETTLED;

    return yield* settledFor({ query, member: auth.member, org: auth.org, user: auth.user });
  },
  (effect) =>
    effect.pipe(
      Effect.catchAll((error) =>
        Effect.logWarning("The settled call context could not be gathered", error).pipe(
          Effect.as(EMPTY_SETTLED),
        ),
      ),
    ),
);

interface PresentMemberIdsOptions {
  readonly callId: string;
  readonly memberId: string;
}

const presentMemberIds = Effect.fn("calls.context.presentMembers")(function* ({
  callId,
  memberId,
}: PresentMemberIdsOptions) {
  const db = yield* PrismaService;

  const present = yield* db.callParticipant.findMany({
    where: { callId, kind: "member", present: true, memberId: { not: null } },
    select: { memberId: true },
  });

  return pipe(
    present,
    Array.filterMap((participant) => Option.fromNullable(participant.memberId)),
    Array.prepend(memberId),
    Array.dedupe,
  );
});

const memberNames = Effect.fn("calls.context.memberNames")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  const members = yield* db.member.findMany({
    where: { id: { in: [...memberIds] } },
    select: { id: true, user: { select: { name: true, firstName: true, lastName: true } } },
  });

  return HashMap.fromIterable(members.map(({ id, user }) => [id, userDisplayName(user)] as const));
});

const newestSource = (provenance: ReadonlyArray<SourceLinkRow>) =>
  Option.match(Array.head(provenance), {
    onNone: () => ({ permalink: null, sourceLabel: null, quote: null }),
    onSome: sourceCitation,
  });

interface OpenCommitmentsOptions {
  readonly call: Pick<Call, "id"> & { readonly teamId: string };
  readonly nowMs: number;
  readonly subject: MemorySubject;
}

const openCommitments = Effect.fn("calls.context.open")(function* ({
  call,
  nowMs,
  subject,
}: OpenCommitmentsOptions) {
  const db = yield* PrismaService;

  const memberIds = yield* presentMemberIds({ callId: call.id, memberId: subject.memberId });
  const rows = yield* db.agentMemory.findMany({
    where: {
      organizationId: subject.orgId,
      scopeKind: "circle",
      teamId: call.teamId,
      kind: "commitment",
      keptAt: null,
      aboutMemberId: { in: memberIds },
      ...AGENT_MEMORY_CURRENT_WHERE,
      AND: [
        agentMemoryAccessibleBy(subject),
        { OR: [{ validUntil: null }, { validUntil: { gt: new Date(nowMs) } }] },
      ],
    },
    orderBy: [{ dueAt: "asc" }, { createdAt: "desc" }, { id: "desc" }],
    take: OPEN_COMMITMENT_LIMIT,
    select: {
      id: true,
      text: true,
      dueAt: true,
      aboutMemberId: true,
      provenance: {
        take: 1,
        orderBy: { createdAt: "desc" },
        where: readableSourceWhere(subject),
        select: MEMORY_SOURCE_LINK_SELECT,
      },
    },
  });

  const names = yield* memberNames(memberIds);

  return Array.filterMap(rows, (row) =>
    Option.map(Option.fromNullable(row.aboutMemberId), (memberId) => ({
      memoryId: row.id,
      memberId,
      name: Option.getOrElse(HashMap.get(names, memberId), () => userDisplayName(null)),
      text: row.text,
      dueAt: row.dueAt?.getTime() ?? null,
      ...newestSource(row.provenance),
    })),
  );
});

interface OwnSummaryHandlesOptions {
  readonly call: Pick<Call, "id" | "transcriptVersion" | "summaryTranscriptVersion">;
  readonly memberId: string;
  readonly stored: CallSummaryHandles | undefined;
}

const ownSummaryHandles = Effect.fn("calls.context.ownHandles")(function* ({
  call,
  memberId,
  stored,
}: OwnSummaryHandlesOptions) {
  const db = yield* PrismaService;

  const participants = yield* db.callParticipant.findMany({
    where: { callId: call.id },
    select: {
      id: true,
      kind: true,
      memberId: true,
      personId: true,
      firstJoinedAt: true,
      createdAt: true,
      person: { select: { memberId: true } },
    },
  });
  const speakers = yield* db.callTranscriptSegment.findMany({
    where: {
      callId: call.id,
      transcriptVersion: call.summaryTranscriptVersion ?? call.transcriptVersion,
    },
    distinct: ["participantId"],
    select: { participantId: true },
  });

  const handles = resolveSummaryHandles({
    participants: Array.map(participants, ({ person, ...participant }) => ({
      ...participant,
      personMemberId: person?.memberId ?? null,
    })),
    speakerIds: new Set(Array.map(speakers, ({ participantId }) => participantId)),
    stored,
  });

  return Array.filterMap(participants, (participant) =>
    participant.kind === "member" && participant.memberId === memberId
      ? Option.fromNullable(handles.get(participant.id))
      : Option.none(),
  );
});

interface LastCallOptions {
  readonly call: Pick<Call, "id" | "startedAt" | "dmMemberAId" | "dmMemberBId"> & {
    readonly postId: string;
    readonly team: { readonly slug: string };
  };
  readonly memberId: string;
}

const lastCallFor = Effect.fn("calls.context.lastCall")(function* ({
  call,
  memberId,
}: LastCallOptions) {
  const found = yield* findLastCall(call);

  if (Option.isNone(found)) return Option.none<CallContextLastCall>();

  const previous = found.value;
  const endedAt = previous.endedAt.getTime();
  const summary = yield* Schema.decodeUnknown(CallSummarySchema)(previous.summary).pipe(
    Effect.option,
  );

  if (Option.isNone(summary)) return Option.none<CallContextLastCall>();

  const ownHandles = yield* ownSummaryHandles({
    call: previous,
    memberId,
    stored: summary.value.handles,
  });

  return Option.some<CallContextLastCall>({
    callId: previous.id,
    title: previous.title,
    endedAt,
    headline: summary.value.headline,
    permalink: getCallRecapPermalink({
      origin: appUrl,
      callId: previous.id,
      postId: call.postId,
      teamSlug: call.team.slug,
      source: CALL_CONTEXT_LINK_SOURCE,
    }),
    nextSteps: Array.filter(
      summary.value.nextSteps,
      ({ owner }) => owner !== null && Array.contains(ownHandles, owner),
    ),
  });
});

const liveTopics = Effect.fn("calls.context.topics")(
  function* (callId: string) {
    const redis = yield* RedisClientService;

    const stored = yield* redis.get(callLiveTopicsKey(callId));

    return yield* Option.match(Option.fromNullable(stored), {
      onNone: () => Effect.succeed(Array.empty<string>()),
      onSome: (json) =>
        Schema.decodeUnknown(StoredTopicsSchema)(json).pipe(Effect.map(({ topics }) => topics)),
    });
  },
  (effect) =>
    effect.pipe(
      Effect.catchTags({
        RedisError: (error) =>
          Effect.logWarning("The call's topics could not be read", error).pipe(
            Effect.as(Array.empty<string>()),
          ),
        ParseError: (error) =>
          Effect.logWarning("The call's stored topics are unreadable", error).pipe(
            Effect.as(Array.empty<string>()),
          ),
      }),
    ),
);

export interface CallContextForOptions {
  readonly callId: string;
  readonly auth: CallContextAuth;
}

export const callContextFor = Effect.fn("calls.context")(function* ({
  callId,
  auth,
}: CallContextForOptions) {
  const analytics = yield* AnalyticsService;

  const nowMs = yield* Clock.currentTimeMillis;
  const { call: loaded } = yield* loadCallForMember({
    callId,
    memberId: auth.member.id,
    organizationId: auth.org.id,
  });
  const topics = yield* liveTopics(loaded.id);
  const extrasEnabled = yield* memoryExtrasEnabled({ org: auth.org, user: auth.user });
  const circleCall = circleCallOf(loaded);

  if (!extrasEnabled || Option.isNone(circleCall)) {
    return { ...EMPTY_CALL_CONTEXT, topics } satisfies CallContext;
  }

  const call = circleCall.value;

  const subject = { memberId: auth.member.id, orgId: auth.org.id, userId: auth.user.id };
  const [settled, open, lastCall, related] = yield* Effect.all(
    [
      conversationSettled({ auth, post: call.post }),
      openCommitments({ call, nowMs, subject }),
      lastCallFor({ call, memberId: auth.member.id }),
      callRelatedFor({ auth, call, nowMs, topics }),
    ],
    { concurrency: 4 },
  );

  yield* analytics.sessionFromAuth(auth, { circleId: call.teamId }).capture("call_context_served", {
    call_id: call.id,
    settled: settled.decisions.length,
    owners: settled.owners.length,
    open_commitments: open.length,
    last_call: Option.isSome(lastCall),
    related: related.length,
  });

  return {
    settled,
    open,
    lastCall: Option.getOrNull(lastCall),
    topics,
    related,
  } satisfies CallContext;
});
