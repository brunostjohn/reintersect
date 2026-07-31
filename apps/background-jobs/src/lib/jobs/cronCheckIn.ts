import type { CronJobMetadata } from "./types";
import { captureCheckIn } from "@sentry/node";
import { type Cause, Effect, Exit, Option } from "effect";
import { IS_DEPLOYED_ENVIRONMENT, IS_LOCAL_DEVELOPMENT } from "#instrumentEnvironment";

const CHECK_IN_MARGIN_MINUTES = 30;
const MAX_RUNTIME_MINUTES = 60;

interface WithCronCheckInOptions<A, Error, Requirements, StartError> {
  readonly capture?: typeof captureCheckIn;
  readonly checkInId?: string;
  readonly cron?: CronJobMetadata;
  readonly effect: Effect.Effect<A, Error, Requirements>;
  readonly enabled?: boolean;
  readonly isTerminalFailure?: (cause: Cause.Cause<Error>) => boolean;
  readonly localDevelopment?: boolean;
  readonly onCheckInStarted?: (checkInId: string) => Effect.Effect<void, StartError>;
}

interface CaptureCheckInBaseOptions {
  readonly capture: typeof captureCheckIn;
  readonly cron: CronJobMetadata;
}

type CaptureCheckInOptions = CaptureCheckInBaseOptions &
  (
    | { readonly status: "in_progress" }
    | { readonly checkInId: string; readonly status: "error" | "ok" }
  );

const cronMonitorConfig = (cron: CronJobMetadata) => ({
  checkinMargin: CHECK_IN_MARGIN_MINUTES,
  failureIssueThreshold: 1,
  maxRuntime: MAX_RUNTIME_MINUTES,
  schedule: { type: "crontab" as const, value: cron.pattern },
  timezone: cron.tz,
});

const captureCronCheckIn = Effect.fn("worker.captureCronCheckIn")(
  (options: CaptureCheckInOptions) =>
    Effect.try(() =>
      options.status === "in_progress"
        ? options.capture(
            { monitorSlug: options.cron.schedulerId, status: options.status },
            cronMonitorConfig(options.cron),
          )
        : options.capture({
            checkInId: options.checkInId,
            monitorSlug: options.cron.schedulerId,
            status: options.status,
          }),
    ).pipe(
      Effect.tapErrorCause((cause) =>
        Effect.logWarning("Failed to capture Sentry cron check-in", {
          cause,
          monitorSlug: options.cron.schedulerId,
          status: options.status,
        }),
      ),
      Effect.option,
    ),
);

export const withCronCheckIn = <A, Error, Requirements, StartError = never>({
  capture = captureCheckIn,
  checkInId,
  cron,
  effect,
  enabled,
  isTerminalFailure = () => true,
  localDevelopment = IS_LOCAL_DEVELOPMENT,
  onCheckInStarted = () => Effect.void,
}: WithCronCheckInOptions<A, Error, Requirements, StartError>): Effect.Effect<
  A,
  Error | StartError,
  Requirements
> => {
  const checkInsEnabled =
    enabled ??
    (IS_DEPLOYED_ENVIRONMENT || (localDevelopment && cron?.monitorInLocalDevelopment === true));
  const activeCron = checkInsEnabled ? Option.fromNullable(cron) : Option.none();
  if (Option.isNone(activeCron)) return effect;

  const metadata = activeCron.value;
  return Effect.gen(function* () {
    const activeCheckInId = yield* Option.match(Option.fromNullable(checkInId), {
      onNone: () =>
        Effect.gen(function* () {
          const startedCheckInId = yield* captureCronCheckIn({
            capture,
            cron: metadata,
            status: "in_progress",
          });

          const persistStartedCheckIn: Effect.Effect<void, StartError> = Option.match(
            startedCheckInId,
            {
              onNone: () => Effect.void,
              onSome: (id) =>
                onCheckInStarted(id).pipe(
                  Effect.tapErrorCause(() =>
                    captureCronCheckIn({
                      capture,
                      checkInId: id,
                      cron: metadata,
                      status: "error",
                    }),
                  ),
                ),
            },
          );
          yield* persistStartedCheckIn;
          return startedCheckInId;
        }),
      onSome: (id) => Effect.succeed(Option.some(id)),
    });

    if (Option.isNone(activeCheckInId)) return yield* effect;

    return yield* effect.pipe(
      Effect.onExit((exit) =>
        Effect.if(
          Exit.match(exit, {
            onFailure: isTerminalFailure,
            onSuccess: () => true,
          }),
          {
            onFalse: () => Effect.void,
            onTrue: () =>
              captureCronCheckIn({
                capture,
                checkInId: activeCheckInId.value,
                cron: metadata,
                status: Exit.isSuccess(exit) ? "ok" : "error",
              }).pipe(Effect.asVoid),
          },
        ),
      ),
    );
  });
};
