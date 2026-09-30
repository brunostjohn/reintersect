import { Duration } from "effect";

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

export const callLiveAgendaIndexKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::agendaIndex`;

export const callLiveAgendaChecksKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::agendaChecks`;

export const callLiveRequestChecksKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::requestChecks`;

export const callLiveRequestThrottleKey = (callId: string) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::requestThrottle`;

export const callLiveDoItsKey = (callId: string) => `${CALL_LIVE_KEY_PREFIX}::{${callId}}::doits`;

interface CallLiveNoteKeyOptions {
  readonly callId: string;
  readonly momentId: string;
}

export const callLiveNoteKey = ({ callId, momentId }: CallLiveNoteKeyOptions) =>
  `${CALL_LIVE_KEY_PREFIX}::{${callId}}::note::${momentId}`;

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
