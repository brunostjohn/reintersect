import { Duration, Option, pipe } from "effect";

const CALL_LIVE_KEY_PREFIX = "reintersect::calls::live";

export const CALL_LIVE_WINDOW_MS = 120_000;
export const CALL_LIVE_WINDOW_MAX_ENTRIES = 400;
export const CALL_LIVE_WINDOW_TTL = Duration.hours(5);
export const CALL_LIVE_STATE_TTL = Duration.hours(5);
export const CALL_LIVE_MOMENTS_MAX = 60;
export const CALL_LIVE_MOMENTS_TTL = Duration.hours(5);
export const CALL_LIVE_HEADLINE_TTL = Duration.hours(5);
export const CALL_LIVE_NUDGE_TTL = Duration.hours(5);
export const CALL_LIVE_GESTURE_TTL = Duration.hours(5);
export const CALL_LIVE_REQUEST_THROTTLE_TTL = Duration.seconds(120);
export const CALL_LIVE_DO_ITS_MAX = 20;
export const CALL_LIVE_TOPICS_TTL = Duration.hours(5);
export const CALL_LIVE_MINUTE_BUDGET_TTL = Duration.hours(5);
export const CALL_LIVE_MINUTE_PASSES_MAX = 240;
export const CALL_LIVE_SPEAKERS_TTL = Duration.hours(5);
export const CALL_LIVE_BUFFER_TTL = Duration.hours(6);
export const CALL_LIVE_EVAL_TTL = Duration.days(14);

export const callLiveSegmentsKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::segments`;

export const callLiveStateKey = (callId: string) => `${CALL_LIVE_KEY_PREFIX}::{${callId}}::state`;

export const callLiveEchoesKey = (callId: string) => `${CALL_LIVE_KEY_PREFIX}::{${callId}}::echoes`;

export const callLiveEchoThrottleKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::echoThrottle`;

export const callLiveMomentsKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::moments`;

export const callLiveHeadlineKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::headline`;

export const callLiveAgendaKey = (callId: string) => `${CALL_LIVE_KEY_PREFIX}::{${callId}}::agenda`;

export const callLiveRequestThrottleKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::requestThrottle`;

export const callLiveTopicsKey = (callId: string) => `${CALL_LIVE_KEY_PREFIX}::{${callId}}::topics`;

export const callLiveMinuteBudgetKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::minuteBudget`;

export const callLiveDoItsKey = (callId: string) => `${CALL_LIVE_KEY_PREFIX}::{${callId}}::doits`;

export const callLiveSpeakersKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::speakers`;

export const callLiveBufferKey = (callId: string) => `${CALL_LIVE_KEY_PREFIX}::{${callId}}::buffer`;

interface CallRoomBufferObjectOptions {
  readonly callId: string;
  readonly trackSid: string;
  readonly chunk: number;
}

export const callRoomBufferObjectKey = ({ callId, trackSid, chunk }: CallRoomBufferObjectOptions) =>
  `voice/buffers/${callId}/${trackSid}/${chunk}.pcm`;

export const callLiveEvalKey = (callId: string) => `${CALL_LIVE_KEY_PREFIX}::{${callId}}::eval`;

export const callEvalPrefix = (callId: string) => `voice/eval/${callId}/`;

export interface CallEvalObject {
  readonly callId: string;
  readonly participantIdentity: string;
  readonly chunk: number;
  readonly startMs: number;
  readonly endMs: number;
}

export const callEvalObjectKey = ({
  callId,
  participantIdentity,
  chunk,
  startMs,
  endMs,
}: CallEvalObject) =>
  `${callEvalPrefix(callId)}${encodeURIComponent(participantIdentity)}/${chunk}-${startMs}-${endMs}.pcm`;

const CALL_EVAL_OBJECT_PATTERN = /^voice\/eval\/([^/]+)\/([^/]+)\/(\d+)-(-?\d+)-(-?\d+)\.pcm$/u;

const decodeIdentity = Option.liftThrowable(decodeURIComponent);

export const parseCallEvalObjectKey = (key: string) =>
  pipe(
    Option.fromNullable(CALL_EVAL_OBJECT_PATTERN.exec(key)),
    Option.flatMap(([, callId = "", identity = "", chunk, startMs, endMs]) =>
      Option.map(
        decodeIdentity(identity),
        (participantIdentity): CallEvalObject => ({
          callId,
          participantIdentity,
          chunk: Number(chunk),
          startMs: Number(startMs),
          endMs: Number(endMs),
        }),
      ),
    ),
  );

interface CallLiveDoItKeyOptions {
  readonly callId: string;
  readonly echoId: string;
}

export const callLiveDoItKey = ({ callId, echoId }: CallLiveDoItKeyOptions) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::doit::${echoId}`;

interface CallLiveNudgeKeyOptions {
  readonly callId: string;
  readonly memberId: string;
}

export const callLiveNudgeKey = ({ callId, memberId }: CallLiveNudgeKeyOptions) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::nudge::${memberId}`;

export const callListenerLeaseName = (callId: string) => `calls:listener:${callId}`;
