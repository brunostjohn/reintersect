import type { CallDebriefParticipant, CallSummary } from "@reintersect/calls";
import type { DebriefContext } from "./types";
import { normalizeEntityName } from "@reintersect/agent-memory";
import {
  participantIdByHandle,
  resolveSummaryHandles,
  summaryItemProbable,
  voiceDisplayNumbers,
} from "@reintersect/calls";
import { ACTOR_IDENTITY_SELECT, type Prisma, PrismaService } from "@reintersect/database";
import {
  displayNameForParticipant,
  externalSpeakerName,
  probablyNamed,
} from "@reintersect/effect/calls";
import { actorDisplayName, userDisplayName } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { isProbableResolution } from "@reintersect/voice";
import { Array, Clock, Effect, HashMap, Match, Option, Order, pipe } from "effect";
import { EXTERNAL_EMAIL_ACTOR_SELECT, externalActorEmails } from "#calls/externalEmails";
import { PUBLISHED_COMMENT } from "#lib/publishedMessages";
import {
  debriefCallEntities,
  loadConsistencyMemories,
  loadContinuityMemories,
} from "./circleReads";
import { DEBRIEF_REPLY_LIMIT } from "./constants";
import {
  counterpartEntityNames,
  loadCounterpartMemories,
  loadDebriefCounterparts,
  loadEarlierCounterpartCalls,
} from "./counterpartReads";

const GUEST_FALLBACK_NAME = "Guest";

const UNKNOWN_SPEAKER = "Unknown speaker";

const FALLBACK_TIME_ZONE = "UTC";

export const DEBRIEF_CALL_SELECT = {
  id: true,
  organizationId: true,
  teamId: true,
  postId: true,
  title: true,
  timeZone: true,
  processingStatus: true,
  summary: true,
  summaryAt: true,
  summaryTranscriptVersion: true,
  transcriptVersion: true,
  startedAt: true,
  createdAt: true,
  createdBy: { select: { id: true, userId: true, timeZone: true } },
  organization: { select: { callConsistencyChecks: true } },
  team: { select: { name: true } },
  post: { select: { title: true, content: true } },
  participants: {
    select: {
      id: true,
      kind: true,
      memberId: true,
      personId: true,
      guestName: true,
      guestEmail: true,
      firstJoinedAt: true,
      createdAt: true,
      deviceParticipantId: true,
      voiceIndex: true,
      voiceResolution: true,
      actor: { select: { externalWorkspaceName: true, ...EXTERNAL_EMAIL_ACTOR_SELECT } },
      member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
      person: { select: { memberId: true, name: true } },
    },
  },
  invites: { where: { cancelledAt: null }, select: { email: true } },
} satisfies Prisma.CallSelect;

type DebriefCallPayload = Prisma.CallGetPayload<{ select: typeof DEBRIEF_CALL_SELECT }>;

export interface DebriefCallRow
  extends Omit<DebriefCallPayload, "teamId" | "postId" | "team" | "post"> {
  readonly teamId: string;
  readonly postId: string;
  readonly team: NonNullable<DebriefCallPayload["team"]>;
  readonly post: NonNullable<DebriefCallPayload["post"]>;
}

export const circleDebriefCall = ({ teamId, postId, team, post, ...row }: DebriefCallPayload) =>
  Option.map(
    Option.all({
      teamId: Option.fromNullable(teamId),
      postId: Option.fromNullable(postId),
      team: Option.fromNullable(team),
      post: Option.fromNullable(post),
    }),
    (scope): DebriefCallRow => ({ ...row, ...scope }),
  );

type DebriefCallParticipant = DebriefCallRow["participants"][number];

const participantName = (participant: DebriefCallParticipant, voiceNumber: number | null) =>
  Match.value(participant).pipe(
    Match.when({ kind: "external" }, ({ guestName, actor }) =>
      externalSpeakerName({
        name: guestName?.trim() || GUEST_FALLBACK_NAME,
        workspaceName: actor?.externalWorkspaceName ?? null,
      }),
    ),
    Match.when({ kind: "voice" }, (voice) => displayNameForParticipant({ ...voice, voiceNumber })),
    Match.orElse(({ guestName, member }) =>
      member === null ? guestName?.trim() || GUEST_FALLBACK_NAME : userDisplayName(member.user),
    ),
  );

const participantNames = (call: DebriefCallRow) => {
  const voiceNumbers = voiceDisplayNumbers(call.participants);

  return new Map(
    Array.map(
      call.participants,
      (participant) =>
        [
          participant.id,
          participantName(participant, voiceNumbers.get(participant.id) ?? null),
        ] as const,
    ),
  );
};

const MEMBERS_THEN_HANDLE = Order.combine(
  Order.mapInput(Order.boolean, ({ kind }: CallDebriefParticipant) => kind === "guest"),
  Order.mapInput(Order.number, ({ handle }: CallDebriefParticipant) => Number(handle.slice(1))),
);

interface HandledParticipantsOptions {
  readonly call: DebriefCallRow;
  readonly summary: CallSummary;
  readonly names: ReadonlyMap<string, string>;
  readonly speakerIds: ReadonlySet<string>;
}

const handledParticipants = ({ call, summary, names, speakerIds }: HandledParticipantsOptions) => {
  const options = {
    participants: Array.map(call.participants, (participant) => ({
      ...participant,
      personMemberId: participant.person?.memberId ?? null,
    })),
    speakerIds,
    stored: summary.handles,
  };
  const handles = resolveSummaryHandles(options);
  const probable = (handle: string) =>
    summaryItemProbable({
      handle,
      segmentSeqs: [],
      handles,
      participants: call.participants,
      segments: [],
    });

  return pipe(
    Array.fromIterable(participantIdByHandle(options)),
    Array.map(([handle, participantId]) => ({
      handle,
      name: probablyNamed(names.get(participantId) ?? UNKNOWN_SPEAKER, probable(handle)),
      kind: handle.startsWith("m") ? ("member" as const) : ("guest" as const),
    })),
    Array.sort(MEMBERS_THEN_HANDLE),
  );
};

type PlainTextInput = Parameters<typeof convertToPlainText>;

const plainText = (type: PlainTextInput[0], content: PlainTextInput[1]) =>
  convertToPlainText(type, content).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.succeed("")),
  );

const loadDebriefConversation = Effect.fn("call.debrief.conversation")(function* (
  call: DebriefCallRow,
) {
  const db = yield* PrismaService;

  const replies = yield* db.teamMessageBoardPostComment.findMany({
    where: { ...PUBLISHED_COMMENT, postId: call.postId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: DEBRIEF_REPLY_LIMIT,
    select: { content: true, createdAt: true, author: { select: ACTOR_IDENTITY_SELECT } },
  });

  const title = yield* plainText("title", call.post.title);
  const body = yield* plainText("posts", call.post.content);
  const replyTexts = yield* Effect.forEach(replies, (reply) =>
    Effect.map(plainText("comments", reply.content), (text) => ({
      authorName: actorDisplayName(reply.author),
      createdAtMs: reply.createdAt.getTime(),
      text,
    })),
  );

  return { title, body, replies: replyTexts };
});

const theirSideContacts = Effect.fn("call.debrief.theirSide")(function* (call: DebriefCallRow) {
  const theirSide = Array.filter(
    call.participants,
    ({ kind }) => kind === "guest" || kind === "external",
  );
  const externals = yield* externalActorEmails(
    Array.filterMap(theirSide, ({ actor }) => Option.fromNullable(actor)),
  );

  return {
    emails: pipe(
      [
        ...Array.filterMap(theirSide, ({ guestEmail }) => Option.fromNullable(guestEmail)),
        ...Array.map(call.invites, ({ email }) => email),
        ...HashMap.values(externals),
      ],
      Array.map((email) => email.trim().toLowerCase()),
      Array.filter((email) => email.length > 0),
      Array.dedupe,
    ),
    names: Array.filterMap(theirSide, ({ guestName }) =>
      Option.filter(Option.fromNullable(guestName?.trim()), (name) => name.length > 0),
    ),
  };
});

export interface LoadCallDebriefContextOptions {
  readonly call: DebriefCallRow;
  readonly summary: CallSummary;
}

export const loadCallDebriefContext = Effect.fn("call.debrief.context")(function* ({
  call,
  summary,
}: LoadCallDebriefContextOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const circle = { organizationId: call.organizationId, teamId: call.teamId, callId: call.id };
  const segments = yield* db.callTranscriptSegment.findMany({
    where: {
      callId: call.id,
      transcriptVersion: call.summaryTranscriptVersion ?? call.transcriptVersion,
    },
    orderBy: [{ startMs: "asc" }, { seq: "asc" }],
    select: { seq: true, participantId: true, startMs: true, text: true },
  });
  const conversation = yield* loadDebriefConversation(call);

  const names = participantNames(call);
  const spokenNames = new Map(
    Array.map(call.participants, ({ id, voiceResolution }) => [
      id,
      probablyNamed(names.get(id) ?? UNKNOWN_SPEAKER, isProbableResolution(voiceResolution)),
    ]),
  );
  const theirSide = yield* theirSideContacts(call);
  const summaryCounterpart = summary.counterpart?.name ?? null;
  const counterpartRows = yield* loadDebriefCounterparts({
    teamId: call.teamId,
    guestEmails: theirSide.emails,
    summaryCounterpart,
  });
  const counterpartNames = counterpartEntityNames({
    counterparts: counterpartRows,
    summaryCounterpart,
    guestNames: theirSide.names,
  });
  const earlierCallIds = yield* loadEarlierCounterpartCalls({
    teamId: call.teamId,
    callId: call.id,
    emails: Array.dedupe([
      ...theirSide.emails,
      ...Array.flatMap(counterpartRows, ({ contacts }) =>
        Array.map(contacts, ({ email }) => email),
      ),
    ]),
  });
  const counterpartMemories = yield* loadCounterpartMemories({
    ...circle,
    names: counterpartNames,
    earlierCallIds,
    now,
  });
  const entities = yield* debriefCallEntities({
    ...circle,
    summary,
    excluded: pipe(
      call.participants,
      Array.filter(({ kind }) => kind === "member"),
      Array.map(({ id }) => normalizeEntityName(names.get(id) ?? "")),
    ),
  });
  const continuity = yield* loadContinuityMemories({ ...circle, entities });
  const consistencyEnabled = call.organization.callConsistencyChecks;
  const consistency = consistencyEnabled
    ? yield* loadConsistencyMemories({ ...circle, summary, counterpartNames })
    : [];

  const context: DebriefContext = {
    circleName: call.team.name,
    callTitle: call.title ?? conversation.title,
    heldAt: call.startedAt ?? call.createdAt,
    timeZone: call.timeZone ?? call.createdBy.timeZone ?? FALLBACK_TIME_ZONE,
    now,
    consistencyEnabled,
    summary,
    participants: handledParticipants({
      call,
      summary,
      names,
      speakerIds: new Set(Array.map(segments, ({ participantId }) => participantId)),
    }),
    segments: Array.map(segments, (segment) => ({
      seq: segment.seq,
      speaker: spokenNames.get(segment.participantId) ?? UNKNOWN_SPEAKER,
      startMs: segment.startMs,
      text: segment.text,
    })),
    conversation,
    counterparts: Array.match(counterpartRows, {
      onEmpty: () =>
        Option.match(Option.fromNullable(summaryCounterpart), {
          onNone: () => [],
          onSome: (name) => [{ name, contacts: theirSide.names }],
        }),
      onNonEmpty: Array.map(({ name, contacts }) => ({
        name,
        contacts: Array.map(contacts, (contact) => contact.name),
      })),
    }),
    memories: [...counterpartMemories, ...continuity, ...consistency],
  };

  return context;
});
