import type { AppRuntimeWarning } from "./schemas";
import type { HostedRuntimeApp } from "./types";
import { AppRuntime } from "@reintersect/effect/services";
import { Effect, Option } from "effect";

const NO_WARNING = Option.none<AppRuntimeWarning>();

const reportOutOfSync =
  (appId: string, warning: AppRuntimeWarning) =>
  ({ _tag }: { readonly _tag: string }) =>
    Effect.logError("Hosted app runtime did not follow a registry change", {
      appId,
      warning,
      reason: _tag,
    }).pipe(Effect.as(Option.some(warning)));

export const redeployHostedApp = Effect.fn("apps.redeployHostedApp")(function* ({
  id,
  hosting,
}: HostedRuntimeApp) {
  const runtime = yield* AppRuntime;

  if (hosting !== "Hosted") return NO_WARNING;

  return yield* runtime
    .redeployApp(id)
    .pipe(Effect.as(NO_WARNING), Effect.catchAll(reportOutOfSync(id, "RedeployFailed")));
});

export const killHostedApp = Effect.fn("apps.killHostedApp")(function* ({
  id,
  hosting,
}: HostedRuntimeApp) {
  const runtime = yield* AppRuntime;

  if (hosting !== "Hosted") return NO_WARNING;

  return yield* runtime
    .kill({ appId: id })
    .pipe(Effect.as(NO_WARNING), Effect.catchAll(reportOutOfSync(id, "TeardownFailed")));
});
