import { HttpApiBuilder } from "@effect/platform";
import { Duration, Effect } from "effect";
import { Api } from "#api";
import { claimConnectInvite } from "./inviteClaim";
import { consumeConnectBudget } from "./rateLimit";
import { serviceUnavailable } from "./serviceUnavailable";

const CONNECT_INVITE_CLAIM_RATE_LIMIT = 20;

const CONNECT_INVITE_CLAIM_RATE_WINDOW = Duration.minutes(10);

export const ConnectInviteClaimApiLive = HttpApiBuilder.group(
  Api,
  "ConnectInviteClaim",
  (handlers) =>
    handlers.handle("claimConnectInvite", ({ path: { token } }) =>
      consumeConnectBudget({
        key: `connect::invite-claim::${token}`,
        limit: CONNECT_INVITE_CLAIM_RATE_LIMIT,
        window: CONNECT_INVITE_CLAIM_RATE_WINDOW,
      }).pipe(
        Effect.andThen(claimConnectInvite(token)),
        Effect.asVoid,
        Effect.catchTag("RedisError", serviceUnavailable("Connect invite claims are unavailable")),
        Effect.tapErrorCause((cause) =>
          Effect.logError("Failed to handle connect.claimConnectInvite", { cause }),
        ),
      ),
    ),
);
