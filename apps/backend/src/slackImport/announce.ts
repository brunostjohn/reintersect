import { PrismaService } from "@reintersect/database";
import { SlackAnnouncementTooLongError, SlackImportStateError } from "@reintersect/effect/errors";
import { AgentEnvironmentDecryptionError } from "@reintersect/effect/schema";
import { AgentEnvironmentEncryption, AnalyticsService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { loadImportForAdmin } from "./access";
import { postPartnerInvites } from "./partnerInvites";
import { postToSlackChannel } from "./slackPost";

export const SLACK_ANNOUNCEMENT_MAX_LENGTH = 4000;

const dbFailure = (message: string) => () => new DbError({ message });

export interface AnnounceSlackImportOptions {
  readonly importId: string;
  readonly channelIds: ReadonlyArray<string>;
  readonly partnerChannelIds: ReadonlyArray<string>;
  readonly text: string;
}

export const announceSlackImport = Effect.fn("slackImport.announce")(function* ({
  importId,
  channelIds,
  partnerChannelIds,
  text,
}: AnnounceSlackImportOptions) {
  const db = yield* PrismaService;
  const encryption = yield* AgentEnvironmentEncryption;
  const analytics = yield* AnalyticsService;

  const { paid, slackImport } = yield* loadImportForAdmin(importId);

  if (slackImport.status !== "active") {
    return yield* new SlackImportStateError({ expected: "active" });
  }

  if (text.length > SLACK_ANNOUNCEMENT_MAX_LENGTH) {
    return yield* new SlackAnnouncementTooLongError();
  }

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.announcement_channels": channelIds.length,
    "slack_import.partner_invite_channels": partnerChannelIds.length,
  });

  if (slackImport.announcedAt !== null) return { results: [] };

  const advanceStep = db.slackImport.updateMany({
    where: { id: importId, wizardStep: "announce" },
    data: { wizardStep: "extras" },
  });

  if (channelIds.length === 0 && partnerChannelIds.length === 0) {
    yield* advanceStep.pipe(Effect.mapError(dbFailure("Failed to skip the Slack announcement")));

    return { results: [] };
  }

  const envelope = yield* db.slackImportPrivate
    .findUnique({ where: { importId }, select: { tokenEnvelope: true } })
    .pipe(
      Effect.mapError(dbFailure("Failed to load the Slack connection")),
      Effect.flatMap((row) =>
        Option.match(Option.fromNullable(row?.tokenEnvelope), {
          onNone: () => Effect.fail(new SlackImportStateError({ expected: "connected" })),
          onSome: Effect.succeed,
        }),
      ),
    );
  const token = yield* encryption
    .decryptSlackImportToken({ importId, envelope })
    .pipe(
      Effect.catchTag("AgentEnvironmentAuthenticationError", (error) =>
        Effect.fail(new AgentEnvironmentDecryptionError({ message: error.message })),
      ),
    );

  const channels = yield* db.slackImportChannel
    .findMany({
      where: { importId, id: { in: [...channelIds] } },
      select: { id: true, slackChannelId: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the Slack channels")));
  const slackChannelIdById = HashMap.fromIterable(
    Array.map(channels, ({ id, slackChannelId }) => [id, slackChannelId] as const),
  );
  const message = `${text}\n\n${new URL("/", appUrl).toString()}`;

  const { count: claimed } = yield* db.slackImport
    .updateMany({
      where: { id: importId, announcedAt: null },
      data: { announcedAt: new Date(yield* Clock.currentTimeMillis) },
    })
    .pipe(Effect.mapError(dbFailure("Failed to claim the Slack announcement")));

  if (claimed === 0) return { results: [] };

  const releaseClaim = db.slackImport
    .update({ where: { id: importId }, data: { announcedAt: null } })
    .pipe(Effect.mapError(dbFailure("Failed to release the Slack announcement")));

  const [announced, invited] = yield* Effect.all([
    Effect.forEach(Array.dedupe(channelIds), (channelId) =>
      Option.match(HashMap.get(slackChannelIdById, channelId), {
        onNone: () => Effect.succeed({ channelId, outcome: "failed" as const }),
        onSome: (slackChannelId) =>
          postToSlackChannel({ token, slackChannelId, text: message }).pipe(
            Effect.map((outcome) => ({ channelId, outcome })),
          ),
      }),
    ),
    postPartnerInvites({ paid, importId, token, channelIds: partnerChannelIds }),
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
    .capture("slack_import_announced", {
      import_id: importId,
      channels: posted,
      failed_channels: announced.length - posted,
    })
    .pipe(Effect.when(() => posted > 0));
  yield* session
    .capture("slack_import_partner_invites_posted", {
      import_id: importId,
      posted: invitesPosted,
      failed: invited.length - invitesPosted,
    })
    .pipe(Effect.when(() => invitesPosted > 0));

  return { results };
});
