import { Effect } from "effect";
import { APIClient, ReintersectClientRuntime } from "$lib/effect";

export const refreshConnectInviteClaim = (token: string) =>
  Effect.gen(function* () {
    const client = yield* APIClient;

    yield* client.ConnectInviteClaim.claimConnectInvite({ path: { token } });
  }).pipe(
    Effect.catchTags({
      ConnectInviteInvalidError: () => Effect.void,
      RateLimitError: () => Effect.void,
      DbError: () => Effect.void,
      ServiceUnavailable: () => Effect.void,
    }),
    Effect.withSpan("connect.refreshInviteClaim"),
    ReintersectClientRuntime.runPromise,
  );
