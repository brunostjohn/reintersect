import { HttpApiBuilder } from "@effect/platform";
import { Effect } from "effect";
import { Api } from "#api";
import { resolveConnectAvatar } from "./avatar";

export const ConnectAvatarApiLive = HttpApiBuilder.group(Api, "ConnectAvatar", (handlers) =>
  handlers.handle("getConnectAvatar", ({ path, urlParams }) =>
    resolveConnectAvatar({ ...path, format: urlParams.f }).pipe(
      Effect.tapErrorTag("DbError", (error) =>
        Effect.logError("Failed to resolve a connect avatar", { cause: error }),
      ),
      Effect.tapErrorTag("S3Error", (error) =>
        Effect.logError("Failed to read a connect avatar", { cause: error }),
      ),
    ),
  ),
);
