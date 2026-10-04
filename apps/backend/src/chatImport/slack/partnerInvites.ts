import type { SlackToken } from "@reintersect/effect/services";
import type { Paid } from "#middleware/paid/definition";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { connectJoinUrl } from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { escapeMrkdwn } from "@reintersect/tiptap/server";
import { Array, Clock, Duration, Effect, HashMap, Option, pipe } from "effect";
import { createInvite } from "#connect/invite";
import { DbError } from "#errors/index";
import { postToSlackChannel } from "./slackPost";

const PARTNER_INVITE_MIN_REMAINING = Duration.days(7);

const dbFailure = (message: string) => () => new DbError({ message });

interface PartnerInviteLinkOptions {
  readonly connectionId: string;
  readonly memberId: string;
}

const partnerInviteLink = Effect.fn("chatImport.slack.partnerInviteLink")(function* ({
  connectionId,
  memberId,
}: PartnerInviteLinkOptions) {
  const db = yield* PrismaService;

  const now = yield* Clock.currentTimeMillis;
  const reusable = yield* db.connectInvite
    .findFirst({
      where: {
        connectionId,
        consumedAt: null,
        conversionSourcePeerId: null,
        expiresAt: { gt: new Date(now + Duration.toMillis(PARTNER_INVITE_MIN_REMAINING)) },
      },
      orderBy: { expiresAt: "desc" },
      select: { id: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the connection invite")));

  return yield* Option.match(Option.fromNullable(reusable), {
    onSome: ({ id }) => Effect.succeed(connectJoinUrl({ shareUrl, token: id })),
    onNone: () => createInvite({ connectionId, memberId }).pipe(Effect.map(({ url }) => url)),
  });
});

interface PostPartnerInviteOptions {
  readonly paid: Paid;
  readonly token: SlackToken;
  readonly channelId: string;
  readonly slackChannelId: string;
  readonly connectionId: string;
}

const postPartnerInvite = Effect.fn("chatImport.slack.postPartnerInvite")(function* ({
  paid,
  token,
  channelId,
  slackChannelId,
  connectionId,
}: PostPartnerInviteOptions) {
  const db = yield* PrismaService;

  const postedAt = new Date(yield* Clock.currentTimeMillis);
  const { count: claimed } = yield* db.chatImportChannel
    .updateMany({
      where: { id: channelId, connectInvitePostedAt: null },
      data: { connectInvitePostedAt: postedAt },
    })
    .pipe(Effect.mapError(dbFailure("Failed to claim the Slack partner invite")));

  if (claimed === 0) return Option.none();

  const release = db.chatImportChannel
    .updateMany({
      where: { id: channelId, connectInvitePostedAt: postedAt },
      data: { connectInvitePostedAt: null },
    })
    .pipe(Effect.mapError(dbFailure("Failed to release the Slack partner invite")));

  const outcome = yield* partnerInviteLink({ connectionId, memberId: paid.member.id }).pipe(
    Effect.flatMap((link) =>
      postToSlackChannel({
        token,
        slackChannelId,
        text: m.connect_import_partner_invite_message({
          workspace: escapeMrkdwn(paid.org.name),
          link,
        }),
      }),
    ),
    Effect.onError(() => Effect.ignore(release)),
  );

  yield* release.pipe(Effect.when(() => outcome !== "posted"));

  return Option.some({ channelId, outcome });
});

export interface PostPartnerInvitesOptions {
  readonly paid: Paid;
  readonly importId: string;
  readonly token: SlackToken;
  readonly channelIds: ReadonlyArray<string>;
}

export const postPartnerInvites = Effect.fn("chatImport.slack.postPartnerInvites")(function* ({
  paid,
  importId,
  token,
  channelIds,
}: PostPartnerInvitesOptions) {
  const db = yield* PrismaService;

  const channels = yield* db.chatImportChannel
    .findMany({
      where: { importId, id: { in: [...channelIds] } },
      select: {
        id: true,
        sourceChannelId: true,
        connectInvitePostedAt: true,
        group: {
          select: {
            team: {
              select: {
                connectPeer: {
                  select: {
                    role: true,
                    connectionId: true,
                    connection: { select: { status: true } },
                  },
                },
              },
            },
          },
        },
      },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack partner channels")));
  const channelsById = HashMap.fromIterable(
    Array.map(channels, (channel) => [channel.id, channel] as const),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.partner_invite_channels": channelIds.length,
  });

  const results = yield* Effect.forEach(Array.dedupe(channelIds), (channelId) =>
    Option.match(HashMap.get(channelsById, channelId), {
      onNone: () => Effect.succeedSome({ channelId, outcome: "failed" as const }),
      onSome: (channel) =>
        pipe(
          Option.fromNullable(channel.group?.team?.connectPeer),
          Option.filter(
            ({ role, connection }) => role === "host" && connection.status === "pending",
          ),
          Option.filter(() => channel.connectInvitePostedAt === null),
          Option.match({
            onNone: () => Effect.succeedNone,
            onSome: ({ connectionId }) =>
              postPartnerInvite({
                paid,
                token,
                channelId,
                slackChannelId: channel.sourceChannelId,
                connectionId,
              }),
          }),
        ),
    }),
  );

  return Array.getSomes(results);
});
