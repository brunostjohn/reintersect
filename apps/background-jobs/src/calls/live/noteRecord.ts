import type { MemoryWrite } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { CallMoment, ListenerCall, LiveTranscriptSegment } from "./types";
import { AgentMemory, CALL_NOTE_TAG } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import {
  CALL_LIVE_GESTURE_TTL,
  callLiveNoteKey,
  parseCallIdentity,
} from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services";
import { Array, Clock, DateTime, Duration, Effect, Exit, Option, pipe } from "effect";
import { timelineOrigin } from "#memory/callTurns";
import {
  AGENT_INITIATIONS_WEEKENDS_ENABLED,
  INITIATION_MORNING_HOUR,
  initiationTimeZone,
  type NextOpenMorningDayOptions,
  nextOpenMorningDay,
} from "#memory/initiations/limits";
import { SearchSyncScheduler } from "#services/searchSync";
import { captureNoteRecorded } from "./analytics";
import { circleFirstName, circleLastName } from "./circleMembers";
import { CALL_NOTE_EXTRACTION_VERSION, NOTE_VALID_FOR } from "./constants";
import { listMoments } from "./momentStore";
import { spokenFirstName } from "./moments";
import { dueNotes, noteBody } from "./notes";
import { readLiveWindow } from "./window";

const ADDRESSEE_SELECT = {
  agentInitiationsEnabled: true,
  deactivated: true,
  organizationId: true,
  timeZone: true,
  user: { select: { firstName: true, lastName: true, name: true } },
} satisfies Prisma.MemberSelect;

export interface CallNoteTextOptions {
  readonly addresseeName: string;
  readonly speakerName: string;
  readonly body: string;
}

export const callNoteText = ({ addresseeName, speakerName, body }: CallNoteTextOptions) =>
  `Note for ${addresseeName} from ${speakerName}: ${body}`;

export const nextLocalMorning = ({ now, timeZone, weekendsEnabled }: NextOpenMorningDayOptions) => {
  const dayLocal = nextOpenMorningDay({ now, timeZone, weekendsEnabled });
  const wallClock = new Date(
    `${dayLocal}T${String(INITIATION_MORNING_HOUR).padStart(2, "0")}:00:00.000Z`,
  );

  return pipe(
    DateTime.makeZoned(wallClock, {
      timeZone: initiationTimeZone(timeZone),
      adjustForTimeZone: true,
    }),
    Option.map(DateTime.toDateUtc),
    Option.getOrElse(() => wallClock),
  );
};

interface QueueNoteInitiationOptions {
  readonly dayLocal: string;
  readonly memberId: string;
  readonly memoryId: string;
  readonly organizationId: string;
}

const queueNoteInitiation = Effect.fn("calls.live.notes.queueInitiation")(function* ({
  dayLocal,
  memberId,
  memoryId,
  organizationId,
}: QueueNoteInitiationOptions) {
  const db = yield* PrismaService;

  const created = yield* db.memberAgentInitiation.createMany({
    data: [
      {
        organizationId,
        memberId,
        dayLocal,
        trigger: "call_note",
        status: "pending",
        memoryIds: [memoryId],
      },
    ],
    skipDuplicates: true,
  });

  if (created.count === 1) return true;

  const appended = yield* db.memberAgentInitiation.updateMany({
    where: {
      memberId,
      dayLocal,
      trigger: "call_note",
      status: "pending",
      NOT: { memoryIds: { has: memoryId } },
    },
    data: { memoryIds: { push: memoryId } },
  });

  return appended.count === 1;
});

export interface RecordCallNoteOptions {
  readonly call: ListenerCall;
  readonly moment: CallMoment;
  readonly window: ReadonlyArray<LiveTranscriptSegment>;
}

export interface RecordedCallNote {
  readonly memoryId: string;
  readonly queuedInitiation: boolean;
  readonly speakerMemberId: string;
}

export const recordCallNote = Effect.fn("calls.live.notes.record")(function* ({
  call,
  moment,
  window,
}: RecordCallNoteOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const searchSync = yield* SearchSyncScheduler;

  const speaker = pipe(
    parseCallIdentity(moment.participantIdentity),
    Option.filter(({ kind }) => kind === "member"),
    Option.map(({ id }) => id),
  );
  const addresseeId = Option.fromNullable(moment.mentionedMemberId);

  if (Option.isNone(speaker) || Option.isNone(addresseeId)) return Option.none<RecordedCallNote>();

  const addressee = yield* db.member
    .findUnique({ where: { id: addresseeId.value }, select: ADDRESSEE_SELECT })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.map(
        Option.filter(
          ({ deactivated, organizationId }) =>
            !deactivated && organizationId === call.organizationId,
        ),
      ),
    );

  if (Option.isNone(addressee)) return Option.none<RecordedCallNote>();

  const addresseeName = circleFirstName(addressee.value.user);
  const note = Option.flatMap(addresseeName, (firstName) =>
    noteBody({
      moment,
      firstName,
      lastName: Option.getOrUndefined(circleLastName(addressee.value.user)),
      window,
    }),
  );

  if (Option.isNone(addresseeName) || Option.isNone(note)) {
    yield* Effect.logInfo("Skipped a call note with nothing left to pass on", {
      callId: call.callId,
      momentId: moment.id,
    });

    return Option.none<RecordedCallNote>();
  }

  const { body, segment } = note.value;
  const callRow = yield* db.call.findUniqueOrThrow({
    where: { id: call.callId },
    select: { createdAt: true, startedAt: true, timelineOriginMs: true, transcriptVersion: true },
  });
  const now = new Date(yield* Clock.currentTimeMillis);
  const morning = {
    now,
    timeZone: addressee.value.timeZone,
    weekendsEnabled: yield* AGENT_INITIATIONS_WEEKENDS_ENABLED,
  };
  const memory: MemoryWrite = {
    scope: { kind: "circle", organizationId: call.organizationId, teamId: call.teamId },
    kind: "work_state",
    text: callNoteText({
      addresseeName: addresseeName.value,
      speakerName: spokenFirstName(moment.name),
      body,
    }),
    salience: "useful",
    aboutMemberId: addresseeId.value,
    dueAt: nextLocalMorning(morning),
    validUntil: new Date(now.getTime() + Duration.toMillis(NOTE_VALID_FOR)),
    tag: CALL_NOTE_TAG,
    provenance: [
      {
        source: {
          sourceKind: "call",
          callId: call.callId,
          postId: call.postId,
          transcriptVersion: callRow.transcriptVersion,
          segment: { id: segment.id, seq: segment.seq, startMs: segment.startMs },
        },
        authorMemberId: speaker.value,
        observedAt: new Date(timelineOrigin(callRow) + segment.startMs),
        quote: body,
      },
    ],
    entities: [],
    relations: [],
    extractionVersion: CALL_NOTE_EXTRACTION_VERSION,
    recordedAt: now,
  };
  const kept = yield* db.agentMemory
    .findFirst({
      where: {
        organizationId: call.organizationId,
        tag: CALL_NOTE_TAG,
        aboutMemberId: addresseeId.value,
        ...AGENT_MEMORY_CURRENT_WHERE,
        provenance: { some: { callId: call.callId, callSegmentSeq: segment.seq } },
      },
      select: { id: true },
    })
    .pipe(Effect.map(Option.fromNullable));
  const written = yield* Option.match(kept, {
    onSome: ({ id }) => Effect.succeed(Option.some(id)),
    onNone: () =>
      agentMemory
        .record({
          organizationId: call.organizationId,
          extractionVersion: CALL_NOTE_EXTRACTION_VERSION,
          operations: [{ operation: "add", memory }],
        })
        .pipe(Effect.map(({ added }) => Option.map(Array.head(added), ({ id }) => id))),
  });

  if (Option.isNone(written)) return Option.none<RecordedCallNote>();

  const memoryId = written.value;

  yield* searchSync.scheduleMemorySync(memoryId);

  const queuedInitiation = yield* Effect.if(addressee.value.agentInitiationsEnabled, {
    onTrue: () =>
      queueNoteInitiation({
        dayLocal: nextOpenMorningDay(morning),
        memberId: addresseeId.value,
        memoryId,
        organizationId: call.organizationId,
      }),
    onFalse: () => Effect.succeed(false),
  });

  return Option.some<RecordedCallNote>({
    memoryId,
    queuedInitiation,
    speakerMemberId: speaker.value,
  });
});

export interface NotesMinuteOptions {
  readonly call: ListenerCall;
  readonly nowMs: number;
}

export const notesMinute = Effect.fn("calls.live.notes.minute")(function* ({
  call,
  nowMs,
}: NotesMinuteOptions) {
  const redis = yield* RedisClientService;

  const due = dueNotes({ moments: yield* listMoments(call.callId), nowMs });

  if (!Array.isNonEmptyReadonlyArray(due)) return;

  const sinceMs = Array.reduce(due, nowMs, (earliest, { atMs }) => Math.min(earliest, atMs));
  const window = yield* readLiveWindow(call.callId, { sinceMs });

  const passOn = Effect.fn("calls.live.notes.passOn")(
    function* (moment: CallMoment) {
      const claim = callLiveNoteKey({ callId: call.callId, momentId: moment.id });
      const claimed = yield* redis.setIfAbsent(claim, "1", CALL_LIVE_GESTURE_TTL);

      if (!claimed) return;

      const recorded = yield* recordCallNote({ call, moment, window }).pipe(
        Effect.onExit(
          Exit.match({
            onFailure: () => redis.delete(claim).pipe(Effect.ignore),
            onSuccess: () => Effect.void,
          }),
        ),
      );

      yield* Effect.forEach(Option.toArray(recorded), ({ queuedInitiation, speakerMemberId }) =>
        captureNoteRecorded({ call, momentId: moment.id, queuedInitiation, speakerMemberId }),
      );
    },
    (effect, moment) =>
      effect.pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not pass on a note left in a call", {
            callId: call.callId,
            momentId: moment.id,
            cause,
          }),
        ),
      ),
  );

  yield* Effect.forEach(due, passOn, { discard: true });
});
