import { HttpApiBuilder } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { Effect } from "effect";
import { createInstallAccessToken } from "./accessTokens";
import { preventTokenCaching } from "./tokenResponses";

export const ReintersectAppInstallsApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "installs",
  (handlers) =>
    handlers.handle("createAccessToken", ({ path }) =>
      preventTokenCaching.pipe(Effect.zipRight(createInstallAccessToken(path.installId))),
    ),
);
