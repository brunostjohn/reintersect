import type { ReintersectAppRuntimeTailEntry } from "@reintersect/api/apps/runtime";
import type { AppTailProps, LogBatch } from "#types";
import {
  REINTERSECT_APP_DISPATCH_ID_HEADER,
  REINTERSECT_APP_FORWARDED_INSTALL_HEADER,
  REINTERSECT_APP_FORWARDED_VERSION_HEADER,
  REINTERSECT_APP_INGRESS_HEADER,
  REINTERSECT_APP_RUNTIME_CALLBACK_MAX_BYTES,
  REINTERSECT_APP_RUNTIME_EXCEPTION_NAME_MAX_LENGTH,
  REINTERSECT_APP_RUNTIME_EXCEPTIONS_MAX,
  REINTERSECT_APP_RUNTIME_LOG_BATCH_MAX,
  REINTERSECT_APP_RUNTIME_LOG_LINES_MAX,
  REINTERSECT_APP_RUNTIME_MESSAGE_MAX_LENGTH,
  ReintersectAppRuntimeTailEntrySchema,
  reintersectAppScriptOwner,
} from "@reintersect/api/apps/runtime";
import { Array, Effect, Either, Option, Predicate, Schema } from "effect";
import { BackendCallbacks } from "#callbacks";

const LOG_BATCH_MAX_BYTES = REINTERSECT_APP_RUNTIME_CALLBACK_MAX_BYTES / 2;

type TraceHeaders = Readonly<Record<string, string>>;

const encoder = new TextEncoder();

const requestHeaders = (event: TraceItem) =>
  Option.fromNullable(event.event).pipe(
    Option.filter((info): info is TraceItemFetchEventInfo => "request" in info),
    Option.map(({ request }): TraceHeaders => request.headers),
    Option.getOrElse((): TraceHeaders => ({})),
  );

const header = (headers: TraceHeaders, name: string) => Option.fromNullable(headers[name]);

const message = (text: string) => text.slice(0, REINTERSECT_APP_RUNTIME_MESSAGE_MAX_LENGTH);

const logText = (value: unknown) =>
  Predicate.isString(value)
    ? value
    : Either.getOrElse(
        Either.try(() => JSON.stringify(value) ?? String(value)),
        () => String(value),
      );

const scriptAttribution = (headers: TraceHeaders, scriptName: string | null) =>
  Option.fromNullable(scriptName).pipe(
    Option.flatMap((name) =>
      Option.all({
        appId: reintersectAppScriptOwner(name),
        versionId: header(headers, REINTERSECT_APP_FORWARDED_VERSION_HEADER),
        scriptName: Option.some(name),
      }),
    ),
    Option.map(
      (identity): AppTailProps => ({
        ...identity,
        installId: Option.getOrNull(header(headers, REINTERSECT_APP_FORWARDED_INSTALL_HEADER)),
      }),
    ),
  );

const isQuiet = (event: TraceItem) =>
  event.outcome === "ok" && event.logs.length === 0 && event.exceptions.length === 0;

const tailEntry = (event: TraceItem, props: Option.Option<AppTailProps>) => {
  const headers = requestHeaders(event);
  const dispatched = header(headers, REINTERSECT_APP_INGRESS_HEADER).pipe(
    Option.exists((ingress) => ingress === "dispatch"),
  );

  return Option.orElse(props, () => scriptAttribution(headers, event.scriptName)).pipe(
    Option.filter(() => !isQuiet(event)),
    Option.map(
      (identity): ReintersectAppRuntimeTailEntry => ({
        ...identity,
        deliveryId: dispatched
          ? Option.getOrNull(header(headers, REINTERSECT_APP_DISPATCH_ID_HEADER))
          : null,
        outcome: event.outcome,
        eventTimestamp: event.eventTimestamp,
        cpuTime: event.cpuTime,
        wallTime: event.wallTime,
        truncated: event.truncated,
        logs: Array.map(Array.take(event.logs, REINTERSECT_APP_RUNTIME_LOG_LINES_MAX), (log) => ({
          level: log.level,
          timestamp: log.timestamp,
          message: message(Array.map(Array.ensure(log.message), logText).join(" ")),
        })),
        exceptions: Array.map(
          Array.take(event.exceptions, REINTERSECT_APP_RUNTIME_EXCEPTIONS_MAX),
          (exception) => ({
            name: exception.name.slice(0, REINTERSECT_APP_RUNTIME_EXCEPTION_NAME_MAX_LENGTH),
            message: message(exception.message),
            timestamp: exception.timestamp,
          }),
        ),
        droppedLogs: Math.max(event.logs.length - REINTERSECT_APP_RUNTIME_LOG_LINES_MAX, 0),
      }),
    ),
    Option.filter(Schema.is(ReintersectAppRuntimeTailEntrySchema)),
  );
};

const fitsBatch = (batch: LogBatch, bytes: number) =>
  batch.entries.length < REINTERSECT_APP_RUNTIME_LOG_BATCH_MAX &&
  batch.bytes + bytes <= LOG_BATCH_MAX_BYTES;

const logBatches = (entries: ReadonlyArray<ReintersectAppRuntimeTailEntry>) =>
  Array.reduce(entries, Array.empty<LogBatch>(), (batches, entry) => {
    const bytes = encoder.encode(JSON.stringify(entry)).byteLength;

    return Option.match(
      Option.filter(Array.last(batches), (batch) => fitsBatch(batch, bytes)),
      {
        onNone: () => Array.append(batches, { entries: [entry], bytes }),
        onSome: (batch) =>
          Array.append(Array.dropRight(batches, 1), {
            entries: Array.append(batch.entries, entry),
            bytes: batch.bytes + bytes,
          }),
      },
    );
  });

export const deliverTail = Effect.fn("appRuntime.tail")(function* (
  events: ReadonlyArray<TraceItem>,
  props: Option.Option<AppTailProps>,
) {
  const callbacks = yield* BackendCallbacks;

  const entries = Array.filterMap(events, (event) => tailEntry(event, props));

  yield* Effect.forEach(
    logBatches(entries),
    (batch) =>
      callbacks.logs(batch.entries).pipe(
        Effect.catchTags({
          BackendUnavailable: () =>
            Effect.logWarning("Dropped app log batch", { entries: batch.entries.length }),
          RuntimeKeyMalformed: ({ variable }) =>
            Effect.logError("Runtime key is malformed", { variable }),
        }),
      ),
    { discard: true },
  );
});
