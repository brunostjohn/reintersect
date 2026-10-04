import type { ConnectViewCircle } from "@reintersect/effect/schema";
import type { ConnectViewTarget } from "./viewContext";
import { ConnectConversionUnavailableError } from "@reintersect/effect/errors";
import { CONNECT_LIVE_PEER_STATUSES } from "@reintersect/effect/schema";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Array, Duration, Effect, Option, pipe } from "effect";
import { createInvite } from "./invite";
import { consumeConnectBudget } from "./rateLimit";
import { loadViewContext } from "./viewContext";

export const CONNECT_VIEW_START_INVITE_TTL = Duration.hours(24);

export const CONNECT_VIEW_START_RATE_LIMIT = 20;

const CONNECT_VIEW_START_RATE_WINDOW = Duration.hours(1);

const ENDED_VIEW_STATUSES: ReadonlyArray<ConnectViewCircle["status"]> = ["disconnected", "revoked"];

export const startViewConversion = Effect.fn("connect.view.start")(function* (
  target: ConnectViewTarget,
) {
  const context = yield* loadViewContext(target);

  yield* consumeConnectBudget({
    key: `connect::view-start::${context.connectionId}::${hashSecret(context.key)}`,
    limit: CONNECT_VIEW_START_RATE_LIMIT,
    window: CONNECT_VIEW_START_RATE_WINDOW,
  });

  if (Array.contains(ENDED_VIEW_STATUSES, context.status)) {
    return yield* new ConnectConversionUnavailableError();
  }

  const { token } = yield* createInvite({
    connectionId: context.connectionId,
    memberId: context.createdByMemberId,
    ttl: CONNECT_VIEW_START_INVITE_TTL,
    conversionSourcePeerId: pipe(
      Array.findFirst(
        context.peers,
        ({ kind, status }) =>
          kind === "slack" && Array.contains(CONNECT_LIVE_PEER_STATUSES, status),
      ),
      Option.map(({ id }) => id),
      Option.getOrNull,
    ),
  });

  return { inviteToken: token };
});
