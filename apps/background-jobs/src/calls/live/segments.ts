import type {
  AwayTracker,
  CallEcho,
  CircleMember,
  ListeningCall,
  LiveSegmentDraft,
  LiveTranscriptSegment,
  OpenedListenSession,
  RoomSession,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { CALL_LIVE_WINDOW_MS } from "@reintersect/effect/calls";
import {
  Array,
  Chunk,
  Clock,
  Duration,
  Effect,
  Fiber,
  Mailbox,
  Option,
  Ref,
  Schedule,
  Stream,
} from "effect";
import { LIVE_HOOK_TIMEOUT } from "./constants";
import { withCallEventSpan } from "./eventSpan";
import {
  bestEffort,
  memberIdentitiesOf,
  publishEcho,
  publishMoment,
  publishSegment,
} from "./fanout";
import { CallLiveHooks } from "./hooks";
import { appendMoments } from "./momentStore";
import { detectMoments } from "./moments";
import { dropSeatedNotes } from "./notes";
import { appendLiveSegment, readLiveWindow } from "./window";

const BATCH_SIZE = 50;
const BATCH_WINDOW = Duration.seconds(1);

const PERSIST_RETRY_SCHEDULE = Schedule.exponential(Duration.millis(200)).pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(3)),
);

interface ToSegmentOptions {
  readonly listen: OpenedListenSession;
  readonly draft: LiveSegmentDraft;
  readonly seq: number;
}

const toSegment = ({ listen, draft, seq }: ToSegmentOptions): LiveTranscriptSegment => ({
  id: draft.id,
  seq,
  participantIdentity: draft.participantIdentity,
  name: draft.name,
  startMs: draft.startMs,
  endMs: draft.endMs,
  text: draft.text,
  final: true,
  participantId: draft.participantId,
  listenSessionId: listen.sessionId,
  trackSid: draft.trackSid,
  transcriptVersion: listen.transcriptVersion,
  memberId: draft.memberId ?? null,
});

export interface SegmentWriterOptions {
  readonly call: ListeningCall;
  readonly session: RoomSession;
  readonly listen: OpenedListenSession;
  readonly circleMembers: ReadonlyArray<CircleMember>;
  readonly away: AwayTracker;
}

export const makeSegmentWriter = Effect.fn("calls.live.segmentWriter")(function* ({
  call,
  session,
  listen,
  circleMembers,
  away,
}: SegmentWriterOptions) {
  const db = yield* PrismaService;
  const hooks = yield* CallLiveHooks;

  const finals = yield* Mailbox.make<LiveSegmentDraft>();
  const nextSeq = yield* Ref.make(listen.nextSeq);
  const written = yield* Ref.make(0);

  const recent = yield* readLiveWindow(call.callId, { sinceMs: 0 }).pipe(
    Effect.catchAllCause((cause) =>
      Effect.logWarning("Could not seed the live window", cause).pipe(
        Effect.as<ReadonlyArray<LiveTranscriptSegment>>([]),
      ),
    ),
    Effect.flatMap(Ref.make),
  );

  const persist = Effect.fn("calls.live.persistSegments")(function* (
    drafts: ReadonlyArray<LiveSegmentDraft>,
    firstSeq: number,
  ) {
    yield* db.$transaction(
      Effect.gen(function* () {
        yield* db.callTranscriptSegment.createMany({
          data: Array.map(drafts, (draft, index) => ({
            id: draft.id,
            callId: call.callId,
            transcriptVersion: listen.transcriptVersion,
            seq: firstSeq + index,
            participantId: draft.participantId,
            listenSessionId: listen.sessionId,
            trackSid: draft.trackSid,
            startMs: draft.startMs,
            endMs: draft.endMs,
            text: draft.text,
            confidence: draft.confidence,
            wordCount: draft.wordCount,
          })),
        });
        yield* db.callListenSession.update({
          where: { id: listen.sessionId },
          data: { segmentCount: { increment: drafts.length } },
        });
      }),
    );
    yield* Ref.update(written, (count) => count + drafts.length);
  });

  const memberIdentities = memberIdentitiesOf(session);

  const heardMoments = Effect.fn("calls.live.heardMoments")(function* (
    segment: LiveTranscriptSegment,
  ) {
    const earlier = yield* Ref.get(recent);
    const detected = detectMoments({ segment, earlier, circleMembers });

    if (!Array.some(detected, ({ kind }) => kind === "note")) return detected;

    const wallMs = yield* Clock.currentTimeMillis;
    const present = yield* session.remoteIdentities;
    const stepped = yield* away.snapshot;

    return dropSeatedNotes({
      moments: detected,
      present,
      away: Array.filter(stepped, ({ untilMs }) => untilMs > wallMs),
    });
  });

  const shareMoments = (segment: LiveTranscriptSegment) =>
    heardMoments(segment).pipe(
      Effect.flatMap((moments) =>
        Effect.when(
          appendMoments({ callId: call.callId, moments }).pipe(
            Effect.zipRight(memberIdentities),
            Effect.flatMap((identities) =>
              Effect.forEach(
                moments,
                (moment) => publishMoment({ session, moment, memberIdentities: identities }),
                { discard: true },
              ),
            ),
          ),
          () => Array.isNonEmptyReadonlyArray(moments),
        ),
      ),
      bestEffort("Could not share a live moment"),
    );

  const echoFor = (segment: LiveTranscriptSegment) =>
    Ref.updateAndGet(recent, (window) =>
      Array.filter(
        Array.append(window, segment),
        (line) => line.endMs >= segment.endMs - CALL_LIVE_WINDOW_MS,
      ),
    ).pipe(
      Effect.flatMap((window) =>
        Option.match(call.circle, {
          onNone: () => Effect.succeedNone,
          onSome: (circleCall) =>
            hooks.onSegment({
              callId: circleCall.callId,
              organizationId: circleCall.organizationId,
              teamId: circleCall.teamId,
              postId: circleCall.postId,
              teamSlug: circleCall.teamSlug,
              transcriptVersion: segment.transcriptVersion,
              createdByMemberId: circleCall.createdByMemberId,
              createdByUserId: circleCall.createdByUserId,
              segment,
              window,
            }),
        }),
      ),
      Effect.timeout(LIVE_HOOK_TIMEOUT),
      Effect.catchAllCause((cause) =>
        Effect.logWarning("The live segment hook failed", cause).pipe(
          Effect.as(Option.none<CallEcho>()),
        ),
      ),
    );

  const fanOut = Effect.fn("calls.live.fanOutSegment")(function* (segment: LiveTranscriptSegment) {
    yield* appendLiveSegment({ callId: call.callId, segment }).pipe(
      bestEffort("Could not append a live segment to the window"),
    );
    yield* publishSegment({ session, segment }).pipe(
      bestEffort("Could not publish a live segment"),
    );
    yield* shareMoments(segment);

    const echo = yield* echoFor(segment);

    yield* Option.match(echo, {
      onNone: () => Effect.void,
      onSome: (found) =>
        memberIdentities.pipe(
          Effect.flatMap((identities) =>
            publishEcho({ session, echo: found, memberIdentities: identities }),
          ),
          bestEffort("Could not publish an echo"),
        ),
    });
  });

  const writeBatch = Effect.fnUntraced(function* (drafts: Chunk.Chunk<LiveSegmentDraft>) {
    const batch = Chunk.toReadonlyArray(drafts);
    const first = yield* Ref.getAndUpdate(nextSeq, (seq) => seq + batch.length);
    const segments = Array.map(batch, (draft, index) =>
      toSegment({ listen, draft, seq: first + index }),
    );

    yield* persist(batch, first).pipe(
      Effect.retry(PERSIST_RETRY_SCHEDULE),
      Effect.matchCauseEffect({
        onFailure: (cause) =>
          Effect.logError("Could not persist live transcript segments", cause).pipe(
            Effect.annotateLogs({ callId: call.callId, count: batch.length }),
          ),
        onSuccess: () => Effect.forEach(segments, fanOut, { discard: true }),
      }),
    );
  }, withCallEventSpan("calls.live.writeBatch"));

  const writer = yield* Mailbox.toStream(finals).pipe(
    Stream.groupedWithin(BATCH_SIZE, BATCH_WINDOW),
    Stream.runForEach(writeBatch),
    Effect.forkScoped,
  );

  return {
    offer: (draft: LiveSegmentDraft) => finals.offer(draft).pipe(Effect.asVoid),
    flush: finals.end.pipe(Effect.zipRight(Fiber.join(writer))),
    segmentCount: Ref.get(written),
  };
});
