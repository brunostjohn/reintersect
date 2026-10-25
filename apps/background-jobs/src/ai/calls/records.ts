import type { SummarySegmentSpeaker } from "@reintersect/calls";
import type { Prisma } from "@reintersect/database";
import type { AgentCall, AgentCallPerson, AgentCallSummary } from "./types";
import { CallSummarySchema, resolveSummaryHandles } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import {
  agentDisplayNameForParticipant,
  displayNameForParticipant,
} from "@reintersect/effect/calls";
import {
  getCallPermalink,
  getCallRecapPermalink,
  getDmCallPermalink,
  getDmCallRecapPermalink,
} from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Data, Effect, HashMap, HashSet, Option, Order, pipe, Schema } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { callDocumentTitle } from "#jobs/meilisearch/callTranscriptDocuments";
import { numberedParticipants } from "./participants";
import { callSpeakerIds, citedVoiceSegments } from "./voices";

const PERSON_NAME_SELECT = {
  select: { user: { select: { name: true, firstName: true, lastName: true } } },
} as const;

const AGENT_CALL_SELECT = {
  id: true,
  postId: true,
  dmMemberAId: true,
  dmMemberBId: true,
  title: true,
  status: true,
  processingStatus: true,
  scheduledFor: true,
  durationMinutes: true,
  startedAt: true,
  durationSeconds: true,
  transcriptVersion: true,
  summaryTranscriptVersion: true,
  summary: true,
  degraded: true,
  degradedGapMinutes: true,
  liveHeadline: true,
  createdAt: true,
  timelineOriginMs: true,
  createdBy: PERSON_NAME_SELECT,
  team: { select: { slug: true } },
  post: { select: { id: true, title: true, aiGeneratedTitle: true } },
  participants: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      kind: true,
      guestName: true,
      memberId: true,
      personId: true,
      deviceParticipantId: true,
      voiceIndex: true,
      voiceResolution: true,
      firstJoinedAt: true,
      createdAt: true,
      invitedAt: true,
      rsvp: true,
      member: PERSON_NAME_SELECT,
      person: { select: { name: true, memberId: true } },
    },
  },
  invites: {
    where: { cancelledAt: null },
    select: { participants: { select: { id: true }, take: 1 } },
  },
  _count: { select: { chatMessages: true } },
} as const satisfies Prisma.CallSelect;

type AgentCallPayload = Prisma.CallGetPayload<{ select: typeof AGENT_CALL_SELECT }>;

export type AgentCallHome = Data.TaggedEnum<{
  Conversation: {
    readonly postId: string;
    readonly teamSlug: string;
    readonly post: NonNullable<AgentCallPayload["post"]>;
  };
  Direct: { readonly memberIds: readonly [string, string] };
}>;

export const AgentCallHome = Data.taggedEnum<AgentCallHome>();

export interface AgentCallRow
  extends Omit<AgentCallPayload, "postId" | "team" | "post" | "dmMemberAId" | "dmMemberBId"> {
  readonly home: AgentCallHome;
}

const agentCallRow = ({
  postId,
  team,
  post,
  dmMemberAId,
  dmMemberBId,
  ...row
}: AgentCallPayload) => {
  const conversation = Option.map(
    Option.all({
      postId: Option.fromNullable(postId),
      team: Option.fromNullable(team),
      post: Option.fromNullable(post),
    }),
    (found) =>
      AgentCallHome.Conversation({
        postId: found.postId,
        teamSlug: found.team.slug,
        post: found.post,
      }),
  );
  const direct = Option.map(
    Option.all([Option.fromNullable(dmMemberAId), Option.fromNullable(dmMemberBId)]),
    (memberIds) => AgentCallHome.Direct({ memberIds }),
  );

  return Option.map(
    Option.orElse(conversation, () => direct),
    (home): AgentCallRow => ({ ...row, home }),
  );
};

type AgentCallParticipantRow = AgentCallRow["participants"][number];

type NumberedParticipant = ReturnType<typeof numberedParticipants<AgentCallParticipantRow>>[number];

export const agentCallTranscriptVersion = (
  call: Pick<AgentCallRow, "summaryTranscriptVersion" | "transcriptVersion">,
) => call.summaryTranscriptVersion ?? call.transcriptVersion;

const DIRECT_CALL_TITLE = "Call";

const directCallTitle = ({ title, participants }: Pick<AgentCallRow, "title" | "participants">) => {
  const own = title?.trim() ?? "";
  const names = Array.map(
    Array.filter(participants, ({ kind }) => kind === "member"),
    displayNameForParticipant,
  );

  if (own.length > 0) return own;

  return Array.isNonEmptyReadonlyArray(names)
    ? `${DIRECT_CALL_TITLE} between ${Array.join(names, " and ")}`
    : DIRECT_CALL_TITLE;
};

export const agentCallTitle = (call: Pick<AgentCallRow, "home" | "title" | "participants">) =>
  AgentCallHome.$match(call.home, {
    Conversation: ({ post }) =>
      Effect.map(callDocumentTitle({ post, title: call.title }), promptContextValue),
    Direct: () => Effect.succeed(promptContextValue(directCallTitle(call))),
  });

const personOf = (participant: AgentCallParticipantRow, name: string): AgentCallPerson => ({
  name: promptContextValue(name),
  guest: participant.kind === "guest",
});

const handleParticipants = ({ participants }: Pick<AgentCallRow, "participants">) =>
  Array.map(participants, (participant) => ({
    ...participant,
    personMemberId: participant.person?.memberId ?? null,
  }));

const callUrl = (call: AgentCallRow, viewerMemberId: Option.Option<string>) =>
  AgentCallHome.$match(call.home, {
    Conversation: ({ postId, teamSlug }) => {
      const path = { origin: appUrl, callId: call.id, postId, teamSlug };

      return call.status === "ended" ? getCallRecapPermalink(path) : getCallPermalink(path);
    },
    Direct: ({ memberIds: [first, second] }) => {
      const path = {
        origin: appUrl,
        callId: call.id,
        personId: Option.contains(viewerMemberId, first) ? second : first,
      };

      return call.status === "ended" ? getDmCallRecapPermalink(path) : getDmCallPermalink(path);
    },
  });

interface SummaryOptions {
  readonly call: AgentCallRow;
  readonly handles: ReadonlyMap<string, string>;
  readonly segments: ReadonlyArray<SummarySegmentSpeaker>;
}

const agentCallSummary = ({ call, handles, segments }: SummaryOptions) =>
  pipe(
    Schema.decodeUnknownOption(CallSummarySchema)(call.summary),
    Option.filter(() => call.processingStatus === "ready"),
    Option.map(
      (summary): AgentCallSummary => ({
        ...summary,
        people: HashMap.fromIterable(
          Array.filterMap(numberedParticipants(call), (participant) =>
            Option.map(
              Option.fromNullable(handles.get(participant.id)),
              (handle) =>
                [handle, personOf(participant, displayNameForParticipant(participant))] as const,
            ),
          ),
        ),
        voices: { handles, participants: call.participants, segments },
      }),
    ),
  );

interface AgentCallOfOptions {
  readonly call: AgentCallRow;
  readonly speakerIds: HashSet.HashSet<string>;
  readonly segments: ReadonlyArray<SummarySegmentSpeaker>;
  readonly viewerMemberId: Option.Option<string>;
}

const certainFirst = Order.mapInput(Order.boolean, ({ voiceResolution }: AgentCallParticipantRow) =>
  isProbableResolution(voiceResolution),
);

const namedPerson = (participant: NumberedParticipant) =>
  personOf(participant, agentDisplayNameForParticipant(participant));

const agentCallOf = Effect.fn("ai.calls.agentCallOf")(function* ({
  call,
  speakerIds,
  segments,
  viewerMemberId,
}: AgentCallOfOptions) {
  const title = yield* agentCallTitle(call);

  const handles = resolveSummaryHandles({
    participants: handleParticipants(call),
    speakerIds: new Set(speakerIds),
    stored: call.summary?.handles,
  });
  const people = Array.filter(numberedParticipants(call), ({ kind }) => kind !== "agent");
  const [invited, attended] = Array.partition(
    people,
    ({ firstJoinedAt, kind }) => firstJoinedAt !== null || kind === "voice",
  );
  const humanOf = ({ id }: AgentCallParticipantRow) => handles.get(id) ?? id;

  return {
    id: call.id,
    postId: AgentCallHome.$match(call.home, {
      Conversation: ({ postId }) => Option.some(postId),
      Direct: () => Option.none<string>(),
    }),
    title,
    url: callUrl(call, viewerMemberId),
    status: call.status,
    processingStatus: call.processingStatus,
    organizer: promptContextValue(userDisplayName(call.createdBy.user)),
    scheduledFor: Option.fromNullable(call.scheduledFor),
    plannedMinutes: Option.fromNullable(call.durationMinutes),
    startedAt: Option.fromNullable(call.startedAt),
    durationSeconds: Option.fromNullable(call.durationSeconds),
    attended: pipe(
      attended,
      Array.sort(certainFirst),
      Array.dedupeWith((left, right) => humanOf(left) === humanOf(right)),
      Array.map(namedPerson),
    ),
    invited: Array.map(invited, namedPerson),
    guestInvites: Array.filter(call.invites, ({ participants }) => participants.length === 0)
      .length,
    summary: agentCallSummary({ call, handles, segments }),
    liveHeadline: Option.map(
      Option.filter(Option.fromNullable(call.liveHeadline), () => call.status === "live"),
      promptContextValue,
    ),
    degraded: call.degraded,
    degradedGapMinutes: Option.fromNullable(call.degradedGapMinutes),
    chatCount: call._count.chatMessages,
  } satisfies AgentCall;
});

export interface LoadAgentCallRowsOptions {
  readonly where: Prisma.CallWhereInput;
  readonly take: number;
}

export const loadAgentCallRows = Effect.fn("ai.calls.loadRows")(function* ({
  where,
  take,
}: LoadAgentCallRowsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.call.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: AGENT_CALL_SELECT,
  });

  return Array.filterMap(rows, agentCallRow);
});

export const agentCallsOf = Effect.fn("ai.calls.agentCallsOf")(function* (
  rows: ReadonlyArray<AgentCallRow>,
) {
  const viewer = yield* Effect.serviceOption(CurrentUser);

  const sources = Array.map(rows, (call) => ({
    id: call.id,
    summary: call.summary,
    summaryVersion: agentCallTranscriptVersion(call),
    participants: call.participants,
  }));
  const speakers = yield* callSpeakerIds(sources);
  const voices = yield* citedVoiceSegments(sources);

  return yield* Effect.forEach(rows, (call) =>
    agentCallOf({
      call,
      speakerIds: Option.getOrElse(HashMap.get(speakers, call.id), () => HashSet.empty<string>()),
      segments: Option.getOrElse(HashMap.get(voices, call.id), () => []),
      viewerMemberId: Option.map(viewer, ({ memberId }) => memberId),
    }),
  );
});
