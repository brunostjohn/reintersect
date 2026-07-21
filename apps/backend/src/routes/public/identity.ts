import { HttpApiBuilder } from "@effect/platform";
import { ReintersectApi } from "@reintersect/api";
import { CurrentReintersectApiPrincipal } from "@reintersect/api/server";
import { Effect } from "effect";

const whoami = Effect.gen(function* () {
  const { access, memberId, userId, workspaceId } = yield* CurrentReintersectApiPrincipal;

  return { access, memberId, userId, workspaceId };
}).pipe(Effect.withSpan("reintersectApi.identity.whoami"));

export const ReintersectIdentityApiLive = HttpApiBuilder.group(
  ReintersectApi,
  "identity",
  (handlers) => handlers.handle("whoami", () => whoami),
);
