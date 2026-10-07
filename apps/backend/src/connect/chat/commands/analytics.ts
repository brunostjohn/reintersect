import type { ConnectChatCommandName } from "@reintersect/effect/services";
import type { ChatChannelConnection, ChatCommandActor } from "./types";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";

interface ChatActorEventOptions {
  readonly channel: ChatChannelConnection;
  readonly actor: ChatCommandActor;
}

const externalSubject = ({ channel, actor }: ChatActorEventOptions) => ({
  userId: `connect-${channel.provider}:${hashSecret(`${actor.workspaceId}:${actor.externalUserId}`)}`,
  orgId: Option.getOrUndefined(channel.hostOrganizationId),
  circleId: Option.getOrUndefined(channel.hostTeamId),
});

interface CaptureChatCommandOptions extends ChatActorEventOptions {
  readonly command: ConnectChatCommandName;
}

export const captureChatCommand = Effect.fn("connect.chat.captureCommand")(function* ({
  command,
  ...event
}: CaptureChatCommandOptions) {
  const analytics = yield* AnalyticsService;

  yield* analytics.forSubject(externalSubject(event)).capture("connect_chat_command_used", {
    target_connection_id: event.channel.connectionId,
    provider: event.channel.provider,
    command,
  });
});

export const captureChatForgetMe = Effect.fn("connect.chat.captureForgetMe")(function* (
  event: ChatActorEventOptions,
) {
  const analytics = yield* AnalyticsService;

  yield* analytics.forSubject(externalSubject(event)).capture("connect_chat_forget_me_used", {
    target_connection_id: event.channel.connectionId,
    provider: event.channel.provider,
  });
});

export const captureChatDisconnected = Effect.fn("connect.chat.captureDisconnected")(
  function* (channel: ChatChannelConnection) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const creator = yield* Effect.transposeMapOption(channel.createdByMemberId, (id) =>
      db.member
        .findUnique({ where: { id }, select: { id: true, userId: true, organizationId: true } })
        .pipe(
          Effect.mapError(() => new DbError({ message: "Failed to load the connection creator" })),
        ),
    );

    yield* Effect.transposeMapOption(Option.flatMap(creator, Option.fromNullable), (member) =>
      analytics
        .forSubject({
          memberId: member.id,
          userId: member.userId,
          orgId: member.organizationId,
          circleId: Option.getOrUndefined(channel.hostTeamId),
        })
        .capture("circle_connection_disconnected", {
          $insert_id: `connect-${channel.provider}-disconnected-${channel.peerId}`,
          target_connection_id: channel.connectionId,
          by: "peer",
          peer_kind: channel.provider,
          reason: "manual",
        }),
    );
  },
  Effect.catchTag("DbError", (error) =>
    Effect.logWarning("Could not record the chat channel disconnect", error),
  ),
);
