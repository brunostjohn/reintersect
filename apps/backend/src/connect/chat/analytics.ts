import type { ConnectChatChannelKind } from "@reintersect/database/generatedClient";
import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { CircleKindChange } from "#connect/types";
import type { ChatPeerRef } from "./types";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { captureCircleKindChange } from "#connect/circleKind";

interface ConnectionCreator {
  readonly id: string;
  readonly userId: string;
  readonly organizationId: string;
}

export interface CaptureChatInstalledOptions {
  readonly connection: { readonly id: string; readonly createdByMember: ConnectionCreator | null };
  readonly teamId: string;
  readonly provider: ConnectChatProvider;
  readonly channel: { readonly kind: ConnectChatChannelKind; readonly private: boolean };
  readonly resumed: boolean;
  readonly replaced: ReadonlyArray<ChatPeerRef>;
  readonly kindChange: Option.Option<CircleKindChange>;
}

export const captureChatInstalled = Effect.fn("connect.chat.captureInstalled")(function* ({
  connection,
  teamId,
  provider,
  channel,
  resumed,
  replaced,
  kindChange,
}: CaptureChatInstalledOptions) {
  const analytics = yield* AnalyticsService;

  yield* Effect.transposeMapOption(Option.fromNullable(connection.createdByMember), (member) => {
    const session = analytics.forSubject({
      memberId: member.id,
      userId: member.userId,
      orgId: member.organizationId,
      circleId: teamId,
    });

    return Effect.all([
      session.capture("connect_chat_installed", {
        target_connection_id: connection.id,
        provider,
        channel_kind: channel.kind,
        private_channel: channel.private,
        resumed,
      }),
      session
        .capture("circle_connection_peer_joined", {
          target_connection_id: connection.id,
          peer_kind: provider,
          via: "invite",
        })
        .pipe(Effect.unless(() => resumed)),
      Effect.forEach(
        replaced,
        ({ kind }) =>
          session.capture("circle_connection_disconnected", {
            target_connection_id: connection.id,
            by: "peer",
            peer_kind: kind,
            reason: "replaced",
          }),
        { discard: true },
      ),
      captureCircleKindChange({ session, change: kindChange }),
    ]);
  });
});
