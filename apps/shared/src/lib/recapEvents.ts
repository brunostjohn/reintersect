import type { QueryClient } from "@tanstack/svelte-query";
import { Duration, Effect, Option, Schedule, Schema, Stream } from "effect";
import { recapQueryKey } from "./recapKeys";

export const RecapProcessingStatus = Schema.Literal(
  "pending",
  "transcribing",
  "summarizing",
  "ready",
  "failed",
  "skipped",
);

export type RecapProcessingStatus = typeof RecapProcessingStatus.Type;

const decodeStatusEvent = Schema.decodeUnknownOption(
  Schema.parseJson(Schema.Struct({ processingStatus: RecapProcessingStatus })),
);

const TERMINAL_STATUSES = new Set<RecapProcessingStatus>(["ready", "failed", "skipped"]);

const RECONNECT_LIMIT = 6;

const RECONNECT_SCHEDULE = Schedule.exponential(Duration.seconds(1)).pipe(
  Schedule.union(Schedule.spaced(Duration.seconds(30))),
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(RECONNECT_LIMIT)),
);

const RECAP_OPEN_BEAT = Duration.millis(600);

class RecapEventsDropped extends Schema.TaggedError<RecapEventsDropped>()(
  "RecapEventsDropped",
  {},
) {}

interface RecapEventsUrlOptions {
  readonly backendUrl: string;
  readonly token: string;
}

export const recapEventsUrl = ({ backendUrl, token }: RecapEventsUrlOptions) =>
  `${backendUrl.replace(/\/+$/u, "")}/call-recap/${encodeURIComponent(token)}/events`;

const nextFrame = Effect.async<void>((resume) => {
  const frame = requestAnimationFrame(() => resume(Effect.void));

  return Effect.sync(() => cancelAnimationFrame(frame));
});

export const afterFirstPaint = Effect.zipRight(nextFrame, nextFrame);

const recapStatuses = (url: string) =>
  Stream.asyncPush<RecapProcessingStatus, RecapEventsDropped>((emit) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const source = new EventSource(url);

        source.addEventListener("status", ({ data }) => {
          const event = decodeStatusEvent(data);

          if (Option.isSome(event)) emit.single(event.value.processingStatus);
        });
        source.addEventListener("error", () => emit.fail(new RecapEventsDropped()));

        return source;
      }),
      (source) => Effect.sync(() => source.close()),
    ),
  ).pipe(
    Stream.takeUntil((status) => TERMINAL_STATUSES.has(status)),
    Stream.retry(RECONNECT_SCHEDULE),
  );

interface FollowRecapOptions {
  readonly url: string;
  readonly onStatus: (status: RecapProcessingStatus) => void;
  readonly onLost: () => void;
  readonly open: () => Promise<void>;
}

export const followRecap = ({ url, onStatus, onLost, open }: FollowRecapOptions) =>
  recapStatuses(url).pipe(
    Stream.runForEach((status) =>
      Effect.sync(() => onStatus(status)).pipe(
        Effect.andThen(
          status === "ready"
            ? Effect.sleep(RECAP_OPEN_BEAT).pipe(Effect.andThen(Effect.promise(open)))
            : Effect.void,
        ),
      ),
    ),
    Effect.catchTag("RecapEventsDropped", () => Effect.sync(onLost)),
  );

interface FollowRecapQueriesOptions {
  readonly queryClient: QueryClient;
  readonly backendUrl: string;
  readonly token: string;
  readonly onStatus: (status: RecapProcessingStatus) => void;
  readonly onLost: () => void;
}

export const followRecapQueries = ({
  queryClient,
  backendUrl,
  token,
  onStatus,
  onLost,
}: FollowRecapQueriesOptions) =>
  followRecap({
    url: recapEventsUrl({ backendUrl, token }),
    onStatus,
    onLost,
    open: () => queryClient.invalidateQueries({ queryKey: recapQueryKey(token) }),
  });
