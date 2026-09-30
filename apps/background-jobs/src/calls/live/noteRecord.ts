import type { MemoryScopeCircle, MemoryScopeMember, MemoryWrite } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { GroundedMinuteItem, ListenerCall } from "./types";
import { AgentMemory, CALL_NOTE_TAG } from "@reintersect/agent-memory";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Clock, DateTime, Duration, Effect, Option, pipe } from "effect";
import { timelineOrigin } from "#memory/callTurns";
import {
  AGENT_INITIATIONS_WEEKENDS_ENABLED,
  INITIATION_MORNING_HOUR,
  initiationTimeZone,
  type NextOpenMorningDayOptions,
  nextOpenMorningDay,
} from "#memory/initiations/limits";
import { SearchSyncScheduler } from "#services/searchSync";
import { circleFirstName } from "./circleMembers";
import { CALL_NOTE_EXTRACTION_VERSION, NOTE_VALID_FOR } from "./constants";

const ADDRESSEE_SELECT = {
  agentInitiationsEnabled: true,
  deactivated: true,
  organizationId: true,
  timeZone: true,
  user: { select: { firstName: true, name: true } },
} satisfies Prisma.MemberSelect;

const SPEAKER_SELECT = {
  callId: true,
  kind: true,
  memberId: true,
  member: { select: { user: { select: { firstName: true, lastName: true, name: true } } } },
} satisfies Prisma.CallParticipantSelect;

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

interface NoteScopeOptions {
  readonly call: ListenerCall;
  readonly addresseeId: string;
  readonly inCircle: boolean;
}

const noteScope = ({
  call,
  addresseeId,
  inCircle,
}: NoteScopeOptions): MemoryScopeCircle | MemoryScopeMember =>
  inCircle
    ? { kind: "circle", organizationId: call.organizationId, teamId: call.teamId }
    : { kind: "member", organizationId: call.organizationId, memberId: addresseeId };

export interface RecordCallNoteOptions {
  readonly call: ListenerCall;
  readonly item: GroundedMinuteItem;
}

export interface RecordedCallNote {
  readonly memoryId: string;
  readonly queuedInitiation: boolean;
  readonly scope: (MemoryScopeCircle | MemoryScopeMember)["kind"];
  readonly speakerMemberId: string;
}

export const recordCallNote = Effect.fn("calls.live.notes.record")(function* ({
  call,
  item,
}: RecordCallNoteOptions) {
  const db = yield* PrismaService;
  const agentMemory = yield* AgentMemory;
  const searchSync = yield* SearchSyncScheduler;

  if (Option.isNone(item.addresseeMemberId)) return Option.none<RecordedCallNote>();

  const addresseeId = item.addresseeMemberId.value;
  const [speaker, addressee] = yield* Effect.all(
    [
      db.callParticipant
        .findUnique({ where: { id: item.speakerParticipantId }, select: SPEAKER_SELECT })
        .pipe(
          Effect.map((row) =>
            pipe(
              Option.fromNullable(row),
              Option.filter(({ callId, kind }) => callId === call.callId && kind === "member"),
              Option.flatMap(({ memberId, member }) =>
                Option.all({
                  memberId: Option.fromNullable(memberId),
                  member: Option.fromNullable(member),
                }),
              ),
            ),
          ),
        ),
      db.member
        .findUnique({
          where: { id: addresseeId },
          select: {
            ...ADDRESSEE_SELECT,
            teamMember: { where: { teamId: call.teamId, disabled: false }, select: { id: true } },
          },
        })
        .pipe(
          Effect.map(Option.fromNullable),
          Effect.map(
            Option.filter(
              ({ deactivated, organizationId }) =>
                !deactivated && organizationId === call.organizationId,
            ),
          ),
        ),
    ],
    { concurrency: 2 },
  );
  const addresseeName = Option.flatMap(addressee, ({ user }) => circleFirstName(user));

  if (Option.isNone(speaker) || Option.isNone(addressee) || Option.isNone(addresseeName)) {
    yield* Effect.logInfo("Skipped a call note it cannot pass on", {
      callId: call.callId,
      itemId: item.id,
    });

    return Option.none<RecordedCallNote>();
  }

  const speakerUser = speaker.value.member.user;
  const scope = noteScope({
    call,
    addresseeId,
    inCircle: Array.isNonEmptyReadonlyArray(addressee.value.teamMember),
  });
  const callRow = yield* db.call.findUniqueOrThrow({
    where: { id: call.callId },
    select: {
      createdAt: true,
      startedAt: true,
      timelineOriginMs: true,
      transcriptSegments: {
        where: { transcriptVersion: item.transcriptVersion, seq: item.seq },
        select: { id: true, startMs: true },
      },
    },
  });
  const now = new Date(yield* Clock.currentTimeMillis);
  const morning = {
    now,
    timeZone: addressee.value.timeZone,
    weekendsEnabled: yield* AGENT_INITIATIONS_WEEKENDS_ENABLED,
  };
  const memory: MemoryWrite = {
    scope,
    kind: "work_state",
    text: callNoteText({
      addresseeName: addresseeName.value,
      speakerName: pipe(
        circleFirstName(speakerUser),
        Option.getOrElse(() => userDisplayName(speakerUser)),
      ),
      body: item.text,
    }),
    salience: "useful",
    aboutMemberId: addresseeId,
    dueAt: nextLocalMorning(morning),
    validUntil: new Date(now.getTime() + Duration.toMillis(NOTE_VALID_FOR)),
    tag: CALL_NOTE_TAG,
    provenance: [
      {
        source: {
          sourceKind: "call",
          callId: call.callId,
          postId: call.postId,
          transcriptVersion: item.transcriptVersion,
          segment: pipe(
            Array.head(callRow.transcriptSegments),
            Option.map(({ id, startMs }) => ({ id, seq: item.seq, startMs })),
            Option.getOrNull,
          ),
        },
        authorMemberId: speaker.value.memberId,
        observedAt: new Date(timelineOrigin(callRow) + item.atMs),
        quote: item.quote,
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
        aboutMemberId: addresseeId,
        ...AGENT_MEMORY_CURRENT_WHERE,
        provenance: { some: { callId: call.callId, callSegmentSeq: item.seq } },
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
        memberId: addresseeId,
        memoryId,
        organizationId: call.organizationId,
      }),
    onFalse: () => Effect.succeed(false),
  });

  return Option.some<RecordedCallNote>({
    memoryId,
    queuedInitiation,
    scope: scope.kind,
    speakerMemberId: speaker.value.memberId,
  });
});
