import type { SlackError } from "@reintersect/effect/errors";
import type { SlackToken } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { CONNECT_RECEIVING_PEER_STATUSES } from "@reintersect/effect/schema";
import { Slack } from "@reintersect/effect/services";
import { Array, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { slackConnectedNotice } from "./slackCopy";
import { openSlackBotToken } from "./slackToken";

const dbFailure = (message: string) => () => new DbError({ message });

export const ignoreNoticeFailure =
  (label: string) =>
  <A, R>(effect: Effect.Effect<A, SlackError | DbError, R>) => {
    const warn = (error: SlackError | DbError) =>
      Effect.logWarning(label, { causeTag: error._tag });

    return effect.pipe(
      Effect.asVoid,
      Effect.catchTags({
        SlackApiError: warn,
        SlackTokenInvalidError: warn,
        SlackRateLimitedError: warn,
        DbError: warn,
      }),
    );
  };

export interface PostChannelNoticeOptions {
  readonly token: SlackToken;
  readonly peerId: string;
  readonly channelId: string;
  readonly installation: { readonly externalWorkspaceId: string; readonly appId: string };
  readonly text: string;
}

const loadChannelNotices = Effect.fn("connect.slack.loadChannelNotices")(function* ({
  channelId,
  installation,
}: Pick<PostChannelNoticeOptions, "channelId" | "installation">) {
  const db = yield* PrismaService;

  const peers = yield* db.teamConnectionPeer
    .findMany({
      where: {
        kind: "slack",
        chatChannelId: channelId,
        chatNoticeMessageId: { not: null },
        chatInstallation: {
          provider: "slack",
          externalWorkspaceId: installation.externalWorkspaceId,
          appId: installation.appId,
        },
      },
      select: { chatNoticeMessageId: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the channel notices")));

  return Array.dedupe(
    Array.filterMap(peers, ({ chatNoticeMessageId }) => Option.fromNullable(chatNoticeMessageId)),
  );
});

export const postChannelNotice = Effect.fn("connect.slack.channelNotice")(function* ({
  token,
  peerId,
  channelId,
  installation,
  text,
}: PostChannelNoticeOptions) {
  const db = yield* PrismaService;
  const slack = yield* Slack;

  const earlier = yield* loadChannelNotices({ channelId, installation });
  const { ts } = yield* slack.postBotMessage({ token, channelId, text });

  yield* db.teamConnectionPeer
    .update({ where: { id: peerId }, data: { chatNoticeMessageId: ts }, select: { id: true } })
    .pipe(Effect.mapError(dbFailure("Failed to store the channel notice")));
  yield* slack.pinMessage({ token, channelId, ts });
  yield* Effect.forEach(
    Array.filter(earlier, (stale) => stale !== ts),
    (stale) =>
      slack
        .unpinMessage({ token, channelId, ts: stale })
        .pipe(ignoreNoticeFailure("Could not unpin an earlier Slack channel notice")),
    { discard: true },
  );
});

interface RefreshNoticeOptions {
  readonly installationId: string;
  readonly envelope: Option.Option<string>;
  readonly channelId: string;
  readonly ts: string;
  readonly text: string;
}

const refreshNotice = Effect.fn("connect.slack.refreshNotice")(function* ({
  installationId,
  envelope,
  channelId,
  ts,
  text,
}: RefreshNoticeOptions) {
  const slack = yield* Slack;

  const token = yield* openSlackBotToken({ installationId, envelope });

  yield* Effect.transposeMapOption(token, (opened) =>
    slack
      .updateMessage({ token: opened, channelId, ts, text })
      .pipe(ignoreNoticeFailure("Could not update the Slack connect notice")),
  );
});

export interface RefreshSlackConnectNoticesOptions {
  readonly connectionId: string;
  readonly readOnlyUrl: string;
}

export const refreshSlackConnectNotices = Effect.fn("connect.slack.refreshNotices")(
  function* ({ connectionId, readOnlyUrl }: RefreshSlackConnectNoticesOptions) {
    const db = yield* PrismaService;

    const host = yield* db.teamConnectionPeer
      .findFirst({
        where: { connectionId, role: "host" },
        select: {
          displayName: true,
          team: { select: { name: true } },
          organization: { select: { name: true } },
        },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the connection host")));

    if (host === null) return;

    const peers = yield* db.teamConnectionPeer
      .findMany({
        where: {
          connectionId,
          kind: "slack",
          status: { in: [...CONNECT_RECEIVING_PEER_STATUSES] },
          chatNoticeMessageId: { not: null },
        },
        select: {
          chatChannelId: true,
          chatNoticeMessageId: true,
          chatInstallation: { select: { id: true, secret: { select: { tokenEnvelope: true } } } },
        },
      })
      .pipe(Effect.mapError(dbFailure("Failed to load the connected Slack channels")));
    const text = slackConnectedNotice({
      circleName: host.team?.name ?? host.displayName,
      workspaceName: host.organization?.name ?? host.displayName,
      readOnlyUrl,
    });

    yield* Effect.forEach(
      Array.filterMap(peers, (peer) =>
        Option.all({
          channelId: Option.fromNullable(peer.chatChannelId),
          ts: Option.fromNullable(peer.chatNoticeMessageId),
          installation: Option.fromNullable(peer.chatInstallation),
        }),
      ),
      ({ channelId, ts, installation }) =>
        refreshNotice({
          installationId: installation.id,
          envelope: Option.fromNullable(installation.secret?.tokenEnvelope),
          channelId,
          ts,
          text,
        }),
      { discard: true },
    );
  },
  Effect.catchTag("DbError", (error) =>
    Effect.logWarning("Could not refresh the Slack connect notices", error),
  ),
);
