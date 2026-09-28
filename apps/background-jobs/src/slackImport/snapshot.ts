import type { SlackConversation, SlackToken } from "@reintersect/effect/services";
import type { SlackImportSubject } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { detectIntegrations } from "@reintersect/slack-export";
import { Array, Chunk, Effect, Option, Stream } from "effect";
import { upsertSnapshotChannels } from "#slackImport/channels";
import { SLACK_CHANNEL_MEMBERS_CONCURRENCY } from "#slackImport/constants";
import { storeEmojiManifest } from "#slackImport/emoji";
import { recordDetectedIntegrations } from "#slackImport/integrations";
import { upsertSnapshotPeople } from "#slackImport/people";
import { failImport, importToken, loadActiveImport, transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";
import {
  conversationToSnapshotChannel,
  snapshotTeamFields,
  userToSnapshotPerson,
} from "#slackImport/snapshotMapping";
import { applySlackWorkspaceLogo } from "#slackImport/workspaceImage";

export const refreshSnapshotCounts = Effect.fn("slackImport.refreshSnapshotCounts")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const channelCount = yield* db.slackImportChannel.count({ where: { importId } });
  const personCount = yield* db.slackImportPerson.count({
    where: { importId, isBot: false, isDeleted: false, isPlaceholder: false },
  });

  yield* db.slackImport.update({ where: { id: importId }, data: { channelCount, personCount } });

  return { channelCount, personCount };
});

interface ChannelMembersOptions {
  readonly token: SlackToken;
  readonly conversation: SlackConversation;
}

const channelMembers = Effect.fn("slackImport.snapshotChannelMembers")(function* ({
  token,
  conversation,
}: ChannelMembersOptions) {
  const slack = yield* Slack;

  if (conversation.isArchived) return [];

  return yield* slack.listConversationMembers({ token, channelId: conversation.id }).pipe(
    Effect.catchTags({
      SlackApiError: ({ cause }) =>
        Effect.logWarning("Skipped Slack channel members", {
          channelId: conversation.id,
          cause: cause._tag,
        }).pipe(Effect.as<ReadonlyArray<string>>([])),
      SlackRateLimitedError: ({ retryAfterMs }) =>
        Effect.logWarning("Skipped rate limited Slack channel members", {
          channelId: conversation.id,
          retryAfterMs,
        }).pipe(Effect.as<ReadonlyArray<string>>([])),
    }),
  );
});

const snapshotWorkspace = Effect.fn("slackImport.snapshotWorkspace")(function* ({
  id: importId,
  organizationId,
}: SlackImportSubject) {
  const db = yield* PrismaService;
  const slack = yield* Slack;
  const scheduling = yield* SlackImportScheduling;

  const token = yield* importToken(importId);
  const team = yield* slack.teamInfo(token);

  yield* db.slackImport.update({ where: { id: importId }, data: snapshotTeamFields(team) });
  yield* applySlackWorkspaceLogo({ importId });

  const conversations = yield* slack.listConversations(token).pipe(Stream.runCollect);
  const channels = yield* Effect.forEach(
    conversations,
    (conversation) =>
      channelMembers({ token, conversation }).pipe(
        Effect.map((memberSlackIds) => conversationToSnapshotChannel(conversation, memberSlackIds)),
      ),
    { concurrency: SLACK_CHANNEL_MEMBERS_CONCURRENCY },
  );

  yield* upsertSnapshotChannels({ importId, channels });
  yield* refreshSnapshotCounts(importId);

  const users = yield* slack.listUsers(token).pipe(Stream.runCollect);
  const people = Chunk.toReadonlyArray(Chunk.map(users, userToSnapshotPerson));

  yield* upsertSnapshotPeople({ importId, organizationId, people });
  yield* refreshSnapshotCounts(importId);
  yield* scheduling.avatars(importId);
  yield* recordDetectedIntegrations({
    importId,
    detections: detectIntegrations({
      botNames: Array.filterMap(people, (person) =>
        Option.liftPredicate(person.displayName, () => person.isBot),
      ),
      integrationLogs: [],
    }),
  });
  yield* storeEmojiManifest({ importId, token }).pipe(
    Effect.catchTags({
      SlackApiError: (error) =>
        Effect.logWarning("Slack emoji list unavailable", { importId, cause: error.operation }),
      SlackRateLimitedError: () => Effect.logWarning("Slack emoji list rate limited", { importId }),
    }),
  );

  return yield* refreshSnapshotCounts(importId);
});

export const runSlackImportSnapshot = Effect.fn("slackImport.runSnapshot")(function* (
  importId: string,
) {
  const scheduling = yield* SlackImportScheduling;

  const active = yield* loadActiveImport(importId);

  if (Option.isNone(active)) return;

  const started = yield* transitionTrack({
    importId,
    track: "snapshot",
    from: ["idle", "queued", "running"],
    to: "running",
  });

  if (!started) return;

  const revoked = failImport({
    importId,
    stage: "snapshot",
    code: "slackAuthRevoked",
    track: "snapshot",
  }).pipe(Effect.as(Option.none()));
  const counts = yield* snapshotWorkspace(active.value).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      SlackTokenInvalidError: () => revoked,
      SlackImportTokenMissingError: () => revoked,
    }),
  );

  if (Option.isNone(counts)) return;

  yield* Effect.annotateCurrentSpan({
    "slack_import.channel_count": counts.value.channelCount,
    "slack_import.person_count": counts.value.personCount,
  });

  const completed = yield* transitionTrack({
    importId,
    track: "snapshot",
    from: ["running"],
    to: "completed",
  });

  if (!completed) return;

  yield* transitionTrack({ importId, track: "proposal", from: ["idle"], to: "queued" });
  yield* scheduling.proposal({ importId, request: 0 });
});
