import type { ChatMessage, People } from "@reintersect/chat-structuring/contract";
import { actOver } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_CHAT_FLAG } from "@reintersect/effect/schema/circleChat";
import { Array, Effect, HashMap, HashSet, Option, pipe, Record } from "effect";
import { userDisplayName } from "#circleChat/load/messages";
import { peopleName } from "#circleChat/load/people";
import {
  CALL_PROMISES_JOB,
  PROMISE_CHANGE_GATE,
  PROMISE_MIN_CONFIDENCE,
} from "#dmExtras/constants";
import { promiseChunks, scopedPromiseTargets } from "#dmExtras/structure";
import { UNSCOPED_DM_TASK } from "#dmExtras/taskLog";
import { timelineOrigin } from "#memory/callTurns";
import { evaluateOrganizationFlag } from "#memory/flag";
import {
  loadCallExternalSpeakers,
  promiseExternalCounterparts,
  recordCallPersonPromises,
  recordPersonCounterparts,
} from "./callExternals.ts";
import { applyPromiseChanges } from "./changes.ts";
import { extractLoggedPromises } from "./extract.ts";
import { cuedActs } from "./gate.ts";
import { aliasIdsOf, loadOpenPromises } from "./open.ts";
import { probableCredit } from "./probable.ts";
import { settlePromiseTask } from "./taskOutcome.ts";
import { counterpartsWithout, promiseLineKey, promiseSourceKey, writePromises } from "./write.ts";

const TURN_TEXT_MAX = 1200;

interface TranscriptSegment {
  readonly seq: number;
  readonly participantId: string;
  readonly startMs: number;
  readonly text: string;
}

interface CallTurn {
  readonly id: string;
  readonly participantId: string;
  readonly startMs: number;
  readonly text: string;
}

export const callTurns = (callId: string, segments: ReadonlyArray<TranscriptSegment>) =>
  Array.reduce(segments, Array.empty<CallTurn>(), (turns: ReadonlyArray<CallTurn>, segment) =>
    Option.match(Array.last(turns), {
      onSome: (previous) =>
        previous.participantId === segment.participantId &&
        previous.text.length + segment.text.length < TURN_TEXT_MAX
          ? [
              ...Array.dropRight(turns, 1),
              { ...previous, text: `${previous.text} ${segment.text}` },
            ]
          : [...turns, { id: `${callId}:${segment.seq}`, ...segment }],
      onNone: () => [{ id: `${callId}:${segment.seq}`, ...segment }],
    }),
  );

const turnMessage = (turn: CallTurn, authorId: string, originMs: number): ChatMessage => ({
  id: turn.id,
  authorId,
  authorKind: "member",
  createdAt: new Date(originMs + turn.startMs).toISOString(),
  text: turn.text.trim(),
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
});

export interface CallSpeaker {
  readonly id: string;
  readonly memberId: string | null;
}

export const speakerMembers = (participants: ReadonlyArray<CallSpeaker>) =>
  HashMap.fromIterable(
    Array.filterMap(participants, ({ id, memberId }) =>
      Option.map(Option.fromNullable(memberId), (member) => [id, member] as const),
    ),
  );

export interface LoadCallMessagesOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
  readonly speakers: HashMap.HashMap<string, string>;
  readonly originMs: number;
}

export const loadCallMessages = Effect.fn("dmExtras.promises.callMessages")(function* ({
  callId,
  transcriptVersion,
  speakers,
  originMs,
}: LoadCallMessagesOptions) {
  const db = yield* PrismaService;

  const segments = yield* db.callTranscriptSegment.findMany({
    where: { callId, transcriptVersion },
    orderBy: { seq: "asc" },
    select: { seq: true, participantId: true, startMs: true, text: true },
  });

  const turns = callTurns(callId, segments);

  return {
    turns,
    messages: Array.filterMap(turns, (turn) =>
      Option.map(HashMap.get(speakers, turn.participantId), (memberId) =>
        turnMessage(turn, memberId, originMs),
      ),
    ),
  };
});

export interface ExtractCallPromisesOptions {
  readonly callId: string;
  readonly transcriptVersion: number;
}

export const extractCallPromises = Effect.fn("dmExtras.promises.call")(function* ({
  callId,
  transcriptVersion,
}: ExtractCallPromisesOptions) {
  const db = yield* PrismaService;

  const call = yield* db.call.findUnique({
    where: { id: callId },
    select: {
      organizationId: true,
      teamId: true,
      postId: true,
      dmMemberAId: true,
      dmMemberBId: true,
      transcriptVersion: true,
      timelineOriginMs: true,
      startedAt: true,
      createdAt: true,
      participants: {
        select: {
          id: true,
          memberId: true,
          voiceResolution: true,
          member: {
            select: {
              timeZone: true,
              user: { select: { name: true, firstName: true, lastName: true } },
            },
          },
        },
      },
    },
  });

  if (call === null || call.transcriptVersion !== transcriptVersion) return 0;

  yield* recordCallPersonPromises({ callId, transcriptVersion });

  const enabled = yield* evaluateOrganizationFlag({
    flag: CIRCLE_CHAT_FLAG,
    organizationId: call.organizationId,
  });

  if (!enabled) return 0;

  const speakers = speakerMembers(call.participants);
  const memberIds = HashSet.fromIterable(HashMap.values(speakers));
  const externals = yield* loadCallExternalSpeakers(callId);
  const people: People = Record.fromEntries(
    Array.filterMap(call.participants, ({ memberId, member }) =>
      Option.flatMap(
        Option.all({ id: Option.fromNullable(memberId), row: Option.fromNullable(member) }),
        ({ id, row }) =>
          Option.map(
            Option.flatMap(userDisplayName(row.user), peopleName),
            (name) => [id, name] as const,
          ),
      ),
    ),
  );
  const timeZones = Record.fromEntries(
    Array.filterMap(call.participants, ({ memberId, member }) =>
      Option.all([Option.fromNullable(memberId), Option.fromNullable(member?.timeZone)]),
    ),
  );
  const originMs = timelineOrigin(call);
  const { messages, turns } = yield* loadCallMessages({
    callId,
    transcriptVersion,
    speakers,
    originMs,
  });
  const lineTimes = Record.fromEntries(
    Array.map(
      messages,
      ({ id, createdAt }) => [promiseLineKey("call", id), new Date(createdAt)] as const,
    ),
  );
  const openCallPromises = loadOpenPromises({
    where: { callId },
    byConversation: false,
    lineTimes,
  });
  const chunks = promiseChunks({
    acted: cuedActs(actOver(messages)),
    cursor: Option.none(),
    open: (yield* openCallPromises).open,
    conversationOf: {},
    changeGate: PROMISE_CHANGE_GATE,
  });
  const counts = yield* Effect.forEach(chunks, (chunk, index) =>
    Effect.gen(function* () {
      const { open, stored } = yield* openCallPromises;
      const { targets, openPromises } = scopedPromiseTargets({
        targets: chunk,
        open,
        conversationOf: {},
      });
      const { logId, settlement, answer } = yield* extractLoggedPromises({
        input: {
          source: "call",
          at: new Date(originMs).toISOString(),
          people,
          timeZones,
          targets,
          openPromises,
        },
        organizationId: call.organizationId,
        requestKey: `${CALL_PROMISES_JOB}-${callId}-${transcriptVersion}-${index}`,
        privacy: true,
        scope: {
          ...UNSCOPED_DM_TASK,
          pairMemberAId: call.dmMemberAId,
          pairMemberBId: call.dmMemberBId,
          teamId: call.teamId,
          callId,
          aliases: aliasIdsOf(openPromises, stored),
        },
      });
      const created = yield* writePromises(
        Array.map(settlement.promises, (promise) => ({
          organizationId: call.organizationId,
          ownerMemberId: promise.ownerId,
          counterpartMemberIds: pipe(
            call.dmMemberAId !== null && call.dmMemberBId !== null
              ? [call.dmMemberAId, call.dmMemberBId]
              : Array.filter(promise.counterpartIds, (id) => HashSet.has(memberIds, id)),
            (ids) => counterpartsWithout(promise.ownerId, ids),
          ),
          text: promise.text,
          dueAt: promise.dueAt,
          source: "call" as const,
          sourceKey: promiseSourceKey("call", promise.messageId, promise.ordinal),
          dmMessageId: null,
          chatMessageId: null,
          callId,
          teamId: call.teamId,
          postId: call.postId,
          pairMemberAId: call.dmMemberAId,
          pairMemberBId: call.dmMemberBId,
          confidence: promise.confidence,
          probable: probableCredit({
            credited: Array.filter(
              call.participants,
              ({ memberId }) => memberId === promise.ownerId,
            ),
            citedSpeakerId: Option.map(
              Array.findFirst(turns, ({ id }) => id === promise.messageId),
              ({ participantId }) => participantId,
            ),
          }),
          taskLogId: logId,
        })),
      );
      const lineOf = HashMap.fromIterable(
        Array.map(
          settlement.promises,
          ({ messageId, ordinal }) =>
            [promiseSourceKey("call", messageId, ordinal), messageId] as const,
        ),
      );

      yield* recordPersonCounterparts(
        Array.map(created, ({ id, sourceKey }) => ({
          promiseId: id,
          personIds: Option.match(HashMap.get(lineOf, sourceKey), {
            onNone: () => [],
            onSome: (lineId) => promiseExternalCounterparts({ turns, externals, lineId }),
          }),
        })),
      );

      const changes = yield* applyPromiseChanges({
        source: "call",
        stored,
        settlement,
        postOf: {},
        taskLogId: logId,
      });

      yield* settlePromiseTask({
        logId,
        answer,
        settlement,
        created,
        changes,
        minConfidence: PROMISE_MIN_CONFIDENCE,
      });

      return created.length;
    }),
  );

  return Array.reduce(counts, 0, (sum, count) => sum + count);
});
