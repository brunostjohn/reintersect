import type { Prisma } from "@reintersect/database";
import type { AgentCall, AgentCallPerson, AgentCallSummary } from "./types";
import { CallSummarySchema } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import { displayNameForParticipant, summaryHandlesByParticipant } from "@reintersect/effect/calls";
import { getCallPermalink, getCallRecapPermalink } from "@reintersect/effect/schema";
import { appUrl, userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, HashSet, Option, pipe, Schema } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { callDocumentTitle } from "#jobs/meilisearch/callTranscriptDocuments";

const PERSON_NAME_SELECT = {
  select: { user: { select: { name: true, firstName: true, lastName: true } } },
} as const;

const AGENT_CALL_SELECT = {
  id: true,
  postId: true,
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
      firstJoinedAt: true,
      createdAt: true,
      invitedAt: true,
      rsvp: true,
      member: PERSON_NAME_SELECT,
    },
  },
  invites: {
    where: { cancelledAt: null },
    select: { participants: { select: { id: true }, take: 1 } },
  },
  _count: { select: { chatMessages: true } },
} as const satisfies Prisma.CallSelect;

export type AgentCallRow = Prisma.CallGetPayload<{ select: typeof AGENT_CALL_SELECT }>;

type AgentCallParticipantRow = AgentCallRow["participants"][number];

export const agentCallTranscriptVersion = (
  call: Pick<AgentCallRow, "summaryTranscriptVersion" | "transcriptVersion">,
) => call.summaryTranscriptVersion ?? call.transcriptVersion;

export const agentCallTitle = (call: Pick<AgentCallRow, "post" | "title">) =>
  Effect.map(callDocumentTitle(call), promptContextValue);

const personOf = (participant: AgentCallParticipantRow): AgentCallPerson => ({
  name: promptContextValue(displayNameForParticipant(participant)),
  guest: participant.kind === "guest",
});

const callUrl = (call: AgentCallRow) => {
  const path = { origin: appUrl, callId: call.id, postId: call.postId, teamSlug: call.team.slug };

  return call.status === "ended" ? getCallRecapPermalink(path) : getCallPermalink(path);
};

interface SummaryOptions {
  readonly call: AgentCallRow;
  readonly speakerIds: HashSet.HashSet<string>;
}

const agentCallSummary = ({ call, speakerIds }: SummaryOptions) =>
  pipe(
    Schema.decodeUnknownOption(CallSummarySchema)(call.summary),
    Option.filter(() => call.processingStatus === "ready"),
    Option.map((summary): AgentCallSummary => {
      const handles = summaryHandlesByParticipant({
        participants: call.participants,
        speakerIds: new Set(speakerIds),
      });

      return {
        ...summary,
        people: HashMap.fromIterable(
          Array.filterMap(call.participants, (participant) =>
            Option.map(
              Option.fromNullable(handles.get(participant.id)),
              (handle) => [handle, personOf(participant)] as const,
            ),
          ),
        ),
      };
    }),
  );

interface AgentCallOfOptions {
  readonly call: AgentCallRow;
  readonly speakerIds: HashSet.HashSet<string>;
}

const agentCallOf = Effect.fn("ai.calls.agentCallOf")(function* ({
  call,
  speakerIds,
}: AgentCallOfOptions) {
  const title = yield* agentCallTitle(call);

  const people = Array.filter(call.participants, ({ kind }) => kind !== "agent");
  const [invited, attended] = Array.partition(
    people,
    ({ firstJoinedAt }) => firstJoinedAt !== null,
  );

  return {
    id: call.id,
    postId: call.postId,
    title,
    url: callUrl(call),
    status: call.status,
    processingStatus: call.processingStatus,
    organizer: promptContextValue(userDisplayName(call.createdBy.user)),
    scheduledFor: Option.fromNullable(call.scheduledFor),
    plannedMinutes: Option.fromNullable(call.durationMinutes),
    startedAt: Option.fromNullable(call.startedAt),
    durationSeconds: Option.fromNullable(call.durationSeconds),
    attended: Array.map(attended, personOf),
    invited: Array.map(invited, personOf),
    guestInvites: Array.filter(call.invites, ({ participants }) => participants.length === 0)
      .length,
    summary: agentCallSummary({ call, speakerIds }),
    liveHeadline: Option.map(
      Option.filter(Option.fromNullable(call.liveHeadline), () => call.status === "live"),
      promptContextValue,
    ),
    degraded: call.degraded,
    degradedGapMinutes: Option.fromNullable(call.degradedGapMinutes),
    chatCount: call._count.chatMessages,
  } satisfies AgentCall;
});

const speakerIdsByCall = Effect.fn("ai.calls.speakerIds")(function* (
  calls: ReadonlyArray<AgentCallRow>,
) {
  const db = yield* PrismaService;

  const summarised = Array.filter(calls, ({ summary }) => summary !== null);

  if (!Array.isNonEmptyReadonlyArray(summarised)) {
    return HashMap.empty<string, HashSet.HashSet<string>>();
  }

  const rows = yield* db.callTranscriptSegment.findMany({
    where: {
      OR: Array.map(summarised, (call) => ({
        callId: call.id,
        transcriptVersion: agentCallTranscriptVersion(call),
      })),
    },
    distinct: ["callId", "participantId"],
    select: { callId: true, participantId: true },
  });

  return Array.reduce(rows, HashMap.empty<string, HashSet.HashSet<string>>(), (speakers, row) =>
    HashMap.modifyAt(speakers, row.callId, (current) =>
      Option.some(
        HashSet.add(
          Option.getOrElse(current, () => HashSet.empty<string>()),
          row.participantId,
        ),
      ),
    ),
  );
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

  return yield* db.call.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take,
    select: AGENT_CALL_SELECT,
  });
});

export const agentCallsOf = Effect.fn("ai.calls.agentCallsOf")(function* (
  rows: ReadonlyArray<AgentCallRow>,
) {
  const speakers = yield* speakerIdsByCall(rows);

  return yield* Effect.forEach(rows, (call) =>
    agentCallOf({
      call,
      speakerIds: Option.getOrElse(HashMap.get(speakers, call.id), () => HashSet.empty<string>()),
    }),
  );
});
