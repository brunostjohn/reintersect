import type { ReadAppRuntimeLogsPayload } from "./activitySchemas";
import { AppRuntimeLogs } from "@reintersect/effect/services";
import { Effect } from "effect";
import { loadManagedApp } from "./access";
import { APP_RUNTIME_LOGS_MAX } from "./activitySchemas";
import { AppNotHostedError, AppRuntimeLogsUnavailableError } from "./errors";

export const readAppRuntimeLogs = Effect.fn("apps.readRuntimeLogs")(function* ({
  appId,
  limit = APP_RUNTIME_LOGS_MAX,
}: typeof ReadAppRuntimeLogsPayload.Type) {
  const logs = yield* AppRuntimeLogs;

  const { app } = yield* loadManagedApp({ appId, allowArchived: true });

  if (app.hosting !== "Hosted") return yield* new AppNotHostedError({ appId });

  return yield* logs
    .read({ appId, limit })
    .pipe(Effect.catchTag("RedisError", () => Effect.fail(new AppRuntimeLogsUnavailableError())));
});
