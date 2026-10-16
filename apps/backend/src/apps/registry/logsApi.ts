import type { AppRuntimeLogEntry } from "@reintersect/effect/services";
import { HttpApiBuilder } from "@effect/platform";
import {
  REINTERSECT_APP_LOGS_MAX,
  ReintersectAppApi,
  ReintersectAppNotHostedError,
} from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { AppRuntimeLogs } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { reintersectApiErrorFields } from "#public/errors";
import { loadDeveloperApp } from "./manifestSync";

const logsUnavailable = () =>
  Effect.fail(
    new ReintersectApiServiceUnavailableError(
      reintersectApiErrorFields("App logs are temporarily unavailable."),
    ),
  );

const toWireLogEntry = (entry: AppRuntimeLogEntry) => ({
  deliveryId: entry.deliveryId,
  installId: entry.installId,
  versionId: entry.versionId,
  outcome: entry.outcome,
  receivedAt: new Date(entry.receivedAt),
  cpuTimeMs: entry.cpuTime,
  wallTimeMs: entry.wallTime,
  truncated: entry.truncated,
  droppedLogs: entry.droppedLogs,
  logs: Array.map(entry.logs, ({ level, message, timestamp }) => ({
    level,
    message,
    timestamp: new Date(timestamp),
  })),
  exceptions: Array.map(entry.exceptions, ({ name, message, timestamp }) => ({
    name,
    message,
    timestamp: new Date(timestamp),
  })),
});

export const ReintersectAppLogsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "logs",
  (handlers) =>
    handlers.handle(
      "list",
      Effect.fn("reintersectAppApi.logs.list")(function* ({ path, urlParams }) {
        const logs = yield* AppRuntimeLogs;

        const { app } = yield* loadDeveloperApp(path.appId);

        if (app.hosting !== "Hosted") {
          return yield* new ReintersectAppNotHostedError({
            ...reintersectApiErrorFields("Only apps hosted by Reintersect keep runtime logs.", [
              "appId",
            ]),
            appId: app.id,
          });
        }

        const entries = yield* logs
          .read({ appId: app.id, limit: urlParams.limit ?? REINTERSECT_APP_LOGS_MAX })
          .pipe(Effect.catchTag("RedisError", logsUnavailable));
        const after = Option.map(Option.fromNullable(urlParams.after), (date) => date.getTime());
        const fresh = Array.filter(entries, (entry) =>
          Option.match(after, {
            onNone: () => true,
            onSome: (afterMs) => entry.receivedAt > afterMs,
          }),
        );

        return { items: Array.map(Array.reverse(fresh), toWireLogEntry) };
      }),
    ),
);
