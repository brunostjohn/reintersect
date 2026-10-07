import type { SlackToken } from "@reintersect/effect/services";
import type { ChatConversionNoticeTarget } from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import {
  CONNECT_CONVERSION_STATUS_REASONS,
  CONNECT_LIVE_PEER_STATUSES,
} from "@reintersect/effect/schema";
import { Slack } from "@reintersect/effect/services";
import { logAndIgnoreFailure, userDisplayName } from "@reintersect/effect/utils";
import { escapeMrkdwn } from "@reintersect/tiptap/server";
import { Array, Clock, Effect, Option, pipe, Schema } from "effect";
import { retireOpenCallCards } from "#connect/calls/retireCards";
import { loadConverter } from "#connect/converter";
import { slackBotToken } from "#connect/slack/token";

class ConversionNoticeSkipped extends Schema.TaggedError<ConversionNoticeSkipped>()(
  "ConversionNoticeSkipped",
  { reason: Schema.Literal("not_converted", "token_missing", "token_invalid") },
) {}

export const slackConversionNotice = (name: string) =>
  `This conversation moved to Reintersect. Ask ${escapeMrkdwn(name)} for access.`;

const loadNoticeTarget = Effect.fn("connect.slack.conversionNotice.load")(function* ({
  chatPeerId,
  convertedPeerId,
}: ChatConversionNoticeTarget) {
  const db = yield* PrismaService;

  const converted = yield* db.teamConnectionPeer.findFirst({
    where: {
      id: convertedPeerId,
      convertedFromPeer: {
        is: {
          id: chatPeerId,
          kind: "slack",
          status: "disconnected",
          statusReason: CONNECT_CONVERSION_STATUS_REASONS.converted,
        },
      },
    },
    select: {
      displayName: true,
      organizationId: true,
      convertedFromPeer: {
        select: {
          chatChannelId: true,
          chatNoticeMessageId: true,
          chatInstallation: { select: { id: true, externalWorkspaceId: true, appId: true } },
        },
      },
    },
  });

  return yield* pipe(
    Option.fromNullable(converted),
    Option.flatMap(({ convertedFromPeer, displayName, organizationId }) =>
      Option.all({
        channelId: Option.fromNullable(convertedFromPeer?.chatChannelId),
        installation: Option.fromNullable(convertedFromPeer?.chatInstallation),
      }).pipe(
        Option.map((slack) => ({
          ...slack,
          connectNoticeTs: Option.fromNullable(convertedFromPeer?.chatNoticeMessageId),
          displayName,
          organizationId,
        })),
      ),
    ),
    Effect.catchTag(
      "NoSuchElementException",
      () => new ConversionNoticeSkipped({ reason: "not_converted" }),
    ),
  );
});

interface ReleaseSlackInstallationOptions {
  readonly slackPeerId: string;
  readonly installation: {
    readonly id: string;
    readonly externalWorkspaceId: string;
    readonly appId: string;
  };
  readonly token: SlackToken;
}

const releaseSlackInstallation = Effect.fn("connect.slack.conversionNotice.release")(function* ({
  slackPeerId,
  installation,
  token,
}: ReleaseSlackInstallationOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const others = yield* db.teamConnectionPeer.findMany({
    where: {
      id: { not: slackPeerId },
      status: { in: [...CONNECT_LIVE_PEER_STATUSES] },
      chatInstallation: {
        provider: "slack",
        externalWorkspaceId: installation.externalWorkspaceId,
        appId: installation.appId,
      },
    },
    select: { chatInstallationId: true },
  });

  if (Array.some(others, ({ chatInstallationId }) => chatInstallationId === installation.id)) {
    return;
  }

  const revokedAt = new Date(yield* Clock.currentTimeMillis);

  yield* slack.revokeToken(token).pipe(Effect.when(() => Array.isEmptyArray(others)));
  yield* db.$transaction(
    Effect.all([
      db.connectChatInstallation.updateMany({
        where: { id: installation.id, status: { not: "revoked" } },
        data: { status: "revoked", revokedAt },
      }),
      db.connectChatInstallationSecret.deleteMany({ where: { installationId: installation.id } }),
    ]),
  );
});

export const postConversionNotice = Effect.fn("connect.slack.conversionNotice")(
  function* (target: ChatConversionNoticeTarget) {
    const db = yield* PrismaService;
    const slack = yield* Slack;

    const { channelId, installation, connectNoticeTs, displayName, organizationId } =
      yield* loadNoticeTarget(target);
    const token = yield* slackBotToken(installation.id).pipe(
      Effect.catchTag(
        "ConnectApplyPeerTerminalError",
        () => new ConversionNoticeSkipped({ reason: "token_missing" }),
      ),
    );
    const converter = yield* loadConverter(organizationId);
    const name = Option.match(converter, {
      onNone: () => displayName,
      onSome: ({ user }) => userDisplayName(user, displayName),
    });
    const { ts } = yield* slack
      .postBotMessage({ token, channelId, text: slackConversionNotice(name) })
      .pipe(
        Effect.catchTag(
          "SlackTokenInvalidError",
          () => new ConversionNoticeSkipped({ reason: "token_invalid" }),
        ),
      );

    yield* db.teamConnectionPeer
      .update({
        where: { id: target.chatPeerId },
        data: { chatNoticeMessageId: ts },
        select: { id: true },
      })
      .pipe(
        logAndIgnoreFailure({
          label: "Could not store the Slack conversion notice",
          context: { ...target },
        }),
      );
    yield* slack.pinMessage({ token, channelId, ts }).pipe(
      logAndIgnoreFailure({
        label: "Could not pin the Slack conversion notice",
        context: { ...target },
      }),
    );
    yield* Effect.transposeMapOption(connectNoticeTs, (noticeTs) =>
      slack.unpinMessage({ token, channelId, ts: noticeTs }),
    ).pipe(
      logAndIgnoreFailure({
        label: "Could not unpin the Slack connect notice",
        context: { ...target },
      }),
    );
    yield* retireOpenCallCards({ slackPeerId: target.chatPeerId });
    yield* releaseSlackInstallation({ slackPeerId: target.chatPeerId, installation, token }).pipe(
      logAndIgnoreFailure({
        label: "Could not release the Slack installation after a conversion",
        context: { ...target },
      }),
    );
  },
  (effect, target) =>
    effect.pipe(
      Effect.catchTag("ConversionNoticeSkipped", ({ reason }) =>
        Effect.logInfo("Skipped the Slack conversion notice", { reason, ...target }),
      ),
    ),
);
