import type { CircleChatAccessOptions } from "#circleChat/types";
import { connectedChatEnabled, isChatCapableCircle } from "@reintersect/database/circleChat";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  CircleChatUnavailableError,
  type CircleChatUnavailableReason,
} from "@reintersect/effect/errors";
import { builder } from "@reintersect/zero";
import { hasActiveTeamMemberBySession, withConnectionPeers } from "@reintersect/zero/helpers";
import { Effect, Option } from "effect";
import { circleChatEnabled } from "#circleChat/flag";

const UNAVAILABLE_MESSAGES = {
  disabled: "Chat isn't on for this workspace yet",
  posts: "This circle is set to posts only",
  connected: "Chat isn't available in this connected circle",
} satisfies Record<CircleChatUnavailableReason, string>;

const unavailable = (teamId: string, reason: CircleChatUnavailableReason) =>
  new CircleChatUnavailableError({ teamId, reason, message: UNAVAILABLE_MESSAGES[reason] });

export const requireCircleChatFlag = Effect.fn("circleChat.requireFlag")(function* ({
  teamId,
  ctx,
}: CircleChatAccessOptions) {
  const enabled = yield* circleChatEnabled({ orgId: ctx.orgId, userId: ctx.userId });

  if (!enabled) return yield* unavailable(teamId, "disabled");
});

export const requireCircleChat = Effect.fn("circleChat.requireAvailable")(function* ({
  teamId,
  ctx,
}: CircleChatAccessOptions) {
  const tx = yield* TransactionService;

  yield* requireCircleChatFlag({ teamId, ctx });

  const team = yield* tx
    .run(
      withConnectionPeers(
        hasActiveTeamMemberBySession(ctx)(builder.team.where("id", "=", teamId)),
      ).one(),
    )
    .pipe(Effect.andThen(Option.fromNullable));

  if (team.kind !== "chat") return yield* unavailable(teamId, "posts");
  if (!isChatCapableCircle(team)) return yield* unavailable(teamId, "connected");

  const partnersEnabled = yield* connectedChatEnabled({
    circle: team,
    isEnabled: (orgId) => circleChatEnabled({ orgId, userId: ctx.userId }),
  });

  if (!partnersEnabled) return yield* unavailable(teamId, "connected");

  return team;
});
