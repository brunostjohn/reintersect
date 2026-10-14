import type { QuietWindowTiming } from "#lib/jobs/quietWindow";
import type { CardRefresh, CirclePass, Recheck } from "./types.ts";
import { CASCADE_SIMULATION } from "@reintersect/chat-structuring/simulate";
import {
  LINK_BATCH_MAX_COUNT,
  LINK_BATCH_MAX_WAIT,
  LINK_BATCH_QUIET,
} from "@reintersect/chat-structuring/window";
import { Array, Duration, Option } from "effect";

export const PLACE_JOB = "structure-chat-place";

export const BATCH_JOB = "structure-chat-batch";

export const RECHECK_JOB = "structure-chat-recheck";

export const CARD_REFRESH_JOB = "refresh-conversation-card";

export const SWEEP_JOB = "sweep-chat-structuring";

export const STRUCTURING_JOB_OPTIONS = {
  attempts: 3,
  backoff: { type: "exponential", delay: 2000, jitter: 0.3 },
} as const;

export const PLACE_WINDOW: QuietWindowTiming = {
  quietPeriod: LINK_BATCH_QUIET,
  maximumDuration: LINK_BATCH_MAX_WAIT,
  maximumCount: LINK_BATCH_MAX_COUNT,
};

export const BATCH_WINDOW: QuietWindowTiming = CASCADE_SIMULATION.batch;

export const CARD_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.seconds(15),
  maximumDuration: Duration.seconds(90),
};

export const CARD_STATE_WINDOW: QuietWindowTiming = {
  quietPeriod: Duration.millis(300),
  maximumDuration: Duration.millis(1500),
};

export const CARD_STATE_KEY = "state";

export const BUSY_RETRY_MIN = Duration.millis(250);

export const BUSY_RETRY_MAX = Duration.millis(750);

export const MAX_BUSY_WAITS = 240;

export const SETTLED_WAKE_KEY = "settled-wake";

export const SETTLED_WAKE_MARGIN = Duration.seconds(2);

const LINE_RETRY_PREFIX = "line-retry-";

const LINE_RETRY_PATTERN = new RegExp(`^${LINE_RETRY_PREFIX}(\\d+)$`);

export const lineRetryKey = (revision: number) => `${LINE_RETRY_PREFIX}${revision}`;

export const lineRetryRevision = (restartKey: string | null) =>
  Option.flatMap(Option.fromNullable(restartKey), (key) =>
    Option.map(Option.fromNullable(LINE_RETRY_PATTERN.exec(key)?.[1]), Number),
  );

export const placeWindowKey = (teamId: string) => `${PLACE_JOB}:${teamId}`;

export const batchWindowKey = (teamId: string) => `${BATCH_JOB}:${teamId}`;

export const cardWindowKey = (postId: string) => `${CARD_REFRESH_JOB}:${postId}`;

export const cardStateWindowKey = (postId: string) =>
  `${CARD_REFRESH_JOB}-${CARD_STATE_KEY}:${postId}`;

export const stateRestartKey = (restartKey: Option.Option<string>) =>
  Option.match(restartKey, {
    onNone: () => CARD_STATE_KEY,
    onSome: (key) => `${CARD_STATE_KEY}-${key}`,
  });

export const isStateRestart = (restartKey: string | null) =>
  Option.exists(
    Option.fromNullable(restartKey),
    (key) => key === CARD_STATE_KEY || key.startsWith(`${CARD_STATE_KEY}-`),
  );

const step = (label: string, count: number) =>
  Option.liftPredicate(`${label}-${count}`, () => count > 0);

export const circlePassKey = ({ teamId, deadlineAt, restartKey, more, wait }: CirclePass) =>
  Array.join(
    [
      teamId,
      String(deadlineAt),
      ...Array.getSomes([Option.fromNullable(restartKey), step("more", more), step("wait", wait)]),
    ],
    "-",
  );

export const recheckKey = ({ placeRequestKey, wait }: Recheck) =>
  Array.join([placeRequestKey, ...Option.toArray(step("wait", wait))], "-");

export const cardRefreshKey = ({ postId, deadlineAt, restartKey }: CardRefresh) =>
  Array.join([postId, String(deadlineAt), ...Option.toArray(Option.fromNullable(restartKey))], "-");

export const jobRequestKey = (job: string, key: string) => `${job}-${key}`;
