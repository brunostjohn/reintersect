import type { AgentEnvironmentAuthenticationError } from "@reintersect/effect/schema";
import type { SlackToken } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import {
  ChatImportStateError,
  SlackAnnouncementTooLongError,
  SlackBotMissingError,
} from "@reintersect/effect/errors";
import { AgentEnvironmentDecryptionError } from "@reintersect/effect/schema";
import { AgentEnvironmentEncryption, AnalyticsService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, HashMap, Option } from "effect";
import { loadImportForAdmin } from "#chatImport/access";
import { DbError } from "#errors/index";
import { postPartnerInvites } from "./partnerInvites";
import { postToSlackChannel } from "./slackPost";

export const SLACK_ANNOUNCEMENT_MAX_LENGTH = 4000;

const dbFailure = (message: string) => () => new DbError({ message });

const unseal = (
  sealed: Effect.Effect<
    SlackToken,
    AgentEnvironmentDecryptionError | AgentEnvironmentAuthenticationError
  >,
) =>
  sealed.pipe(
    Effect.catchTag("AgentEnvironmentAuthenticationError", (error) =>
      Effect.fail(new AgentEnvironmentDecryptionError({ message: error.message })),
    ),
  );

export interface AnnounceSlackImportOptions {
  readonly importId: string;
  readonly channelIds: ReadonlyArray<string>;
  readonly partnerChannelIds: ReadonlyArray<string>;
  readonly text: string;
}

export const announceSlackImport = Effect.fn("chatImport.slack.announce")(function* ({
  importId,
  channelIds,
  partnerChannelIds,
  text,
}: AnnounceSlackImportOptions) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;
  const analytics = yield* AnalyticsService;

  const { paid, chatImport } = yield* loadImportForAdmin(importId);

  if (chatImport.status !== "active") {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  if (chatImport.provider !== "slack") {
    return yield* new ChatImportStateError({ expected: "slack" });
  }

  if (text.length > SLACK_ANNOUNCEMENT_MAX_LENGTH) {
    return yield* new SlackAnnouncementTooLongError();
  }

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.announcement_channels": channelIds.length,
    "slack_import.partner_invite_channels": partnerChannelIds.length,
  });

  if (chatImport.announcedAt !== null) return { results: [] };

  const advanceStep = db.chatImport.updateMany({
    where: { id: importId, wizardStep: "announce" },
    data: { wizardStep: "extras" },
  });

  if (channelIds.length === 0 && partnerChannelIds.length === 0) {
    yield* advanceStep.pipe(Effect.mapError(dbFailure("Failed to skip the Slack announcement")));

    return { results: [] };
  }

  const secrets = yield* db.chatImportPrivate
    .findUnique({ where: { importId }, select: { tokenEnvelope: true, botTokenEnvelope: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack connection")));
  const envelope = yield* Option.match(Option.fromNullable(secrets?.tokenEnvelope), {
    onNone: () => Effect.fail(new ChatImportStateError({ expected: "connected" })),
    onSome: Effect.succeed,
  });
  const botToken = yield* Effect.fromNullable(secrets?.botTokenEnvelope).pipe(
    Effect.mapError(() => new SlackBotMissingError()),
    Effect.flatMap((botEnvelope) =>
      unseal(encryption.decryptChatImportBotToken({ importId, envelope: botEnvelope })),
    ),
    Effect.when(() => channelIds.length > 0),
  );
  const userToken = yield* unseal(encryption.decryptChatImportToken({ importId, envelope }));

  const channels = yield* db.chatImportChannel
    .findMany({
      where: { importId, id: { in: [...channelIds] } },
      select: { id: true, sourceChannelId: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack channels")));
  const sourceChannelIdById = HashMap.fromIterable(
    Array.map(channels, ({ id, sourceChannelId }) => [id, sourceChannelId] as const),
  );
  const message = `${text}\n\n${new URL("/", appUrl).toString()}`;

  const { count: claimed } = yield* db.chatImport
    .updateMany({
      where: { id: importId, announcedAt: null },
      data: { announcedAt: new Date(yield* Clock.currentTimeMillis) },
    })
    .pipe(Effect.mapError(dbFailure("Failed to claim the Slack announcement")));

  if (claimed === 0) return { results: [] };

  const releaseClaim = db.chatImport
    .update({ where: { id: importId }, data: { announcedAt: null } })
    .pipe(Effect.mapError(dbFailure("Failed to release the Slack announcement")));

  const [announced, invited] = yield* Effect.all([
    Effect.forEach(Array.dedupe(channelIds), (channelId) =>
      Option.match(Option.all([HashMap.get(sourceChannelIdById, channelId), botToken]), {
        onNone: () => Effect.succeed({ channelId, outcome: "failed" as const }),
        onSome: ([sourceChannelId, appToken]) =>
          postToSlackChannel({
            token: appToken,
            slackChannelId: sourceChannelId,
            text: message,
          }).pipe(Effect.map((outcome) => ({ channelId, outcome }))),
      }),
    ),
    postPartnerInvites({ paid, importId, token: userToken, channelIds: partnerChannelIds }),
  ]).pipe(Effect.onError(() => Effect.ignore(releaseClaim)));

  const results = Array.appendAll(announced, invited);
  const posted = Array.filter(announced, ({ outcome }) => outcome === "posted").length;
  const invitesPosted = Array.filter(invited, ({ outcome }) => outcome === "posted").length;

  if (posted + invitesPosted === 0) {
    yield* releaseClaim;

    return { results };
  }

  yield* advanceStep.pipe(Effect.mapError(dbFailure("Failed to record the Slack announcement")));

  const session = analytics.sessionFromAuth(paid);

  yield* session
    .capture("import_announced", {
      import_id: importId,
      provider: "slack",
      channels: posted,
      failed_channels: announced.length - posted,
    })
    .pipe(Effect.when(() => posted > 0));
  yield* session
    .capture("import_partner_invites_posted", {
      import_id: importId,
      provider: "slack",
      posted: invitesPosted,
      failed: invited.length - invitesPosted,
    })
    .pipe(Effect.when(() => invitesPosted > 0));

  return { results };
});
