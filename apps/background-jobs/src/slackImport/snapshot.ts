import type { SlackConversation, SlackToken } from "@reintersect/effect/services";
import type { SlackImportRow } from "#slackImport/types";
import { PrismaService } from "@reintersect/database";
import { Slack } from "@reintersect/effect/services";
import { detectIntegrations } from "@reintersect/slack-export";
import {
  Array,
  Chunk,
  Clock,
  Deferred,
  Effect,
  HashMap,
  HashSet,
  Option,
  Ref,
  Stream,
} from "effect";
import { activityWindow } from "#slackImport/activityEvidence";
import { importGrantsSearch } from "#slackImport/activityProbe";
import { recordActivitySweep, sweepActivity } from "#slackImport/activitySweep";
import { channelMembers, mergeChannelSharing, upsertSnapshotChannels } from "#slackImport/channels";
import {
  SLACK_ACTIVITY_SWEEP_GRACE,
  SLACK_CHANNEL_MEMBERS_CONCURRENCY,
} from "#slackImport/constants";
import { storeEmojiManifest } from "#slackImport/emoji";
import { recordDetectedIntegrations } from "#slackImport/integrations";
import { upsertSnapshotPeople } from "#slackImport/people";
import { failImport, importToken, loadActiveImport, transitionTrack } from "#slackImport/runState";
import { SlackImportScheduling } from "#slackImport/scheduling";
import { recordSharedTeams } from "#slackImport/sharedTeams";
import {
  botUserIdsOf,
  conversationToSnapshotChannel,
  conversationToSweepChannel,
  probeOrder,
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

interface SnapshotChannelsOptions {
  readonly importId: string;
  readonly token: SlackToken;
  readonly conversations: ReadonlyArray<SlackConversation>;
  readonly fetchedMembers: Ref.Ref<HashMap.HashMap<string, ReadonlyArray<string>>>;
  readonly membersFetched: Deferred.Deferred<void>;
}

const snapshotChannels = Effect.fn("slackImport.snapshotChannels")(function* ({
  importId,
  token,
  conversations,
  fetchedMembers,
  membersFetched,
}: SnapshotChannelsOptions) {
  const channels = yield* Effect.forEach(
    conversations,
    (conversation) =>
      channelMembers({ token, conversation }).pipe(
        Effect.tap(({ memberSlackIds }) =>
          Ref.update(fetchedMembers, HashMap.set(conversation.id, memberSlackIds)),
        ),
        Effect.map((members) => conversationToSnapshotChannel(conversation, members)),
      ),
    { concurrency: SLACK_CHANNEL_MEMBERS_CONCURRENCY },
  );

  yield* Deferred.succeed(membersFetched, undefined);
  yield* upsertSnapshotChannels({ importId, channels });
  yield* refreshSnapshotCounts(importId);
});

interface SnapshotPeopleOptions {
  readonly importId: string;
  readonly organizationId: string;
  readonly token: SlackToken;
}

const snapshotPeople = Effect.fn("slackImport.snapshotPeople")(function* ({
  importId,
  organizationId,
  token,
}: SnapshotPeopleOptions) {
  const slack = yield* Slack;

  const users = yield* slack.listUsers(token).pipe(Stream.runCollect);
  const people = Chunk.toReadonlyArray(Chunk.map(users, userToSnapshotPerson));

  yield* upsertSnapshotPeople({ importId, organizationId, people });

  return people;
});

const snapshotWorkspace = Effect.fn("slackImport.snapshotWorkspace")(function* ({
  id: importId,
  organizationId,
  windowDays,
}: SlackImportRow) {
  const db = yield* PrismaService;
  const slack = yield* Slack;
  const scheduling = yield* SlackImportScheduling;

  const token = yield* importToken(importId);
  const team = yield* slack.teamInfo(token);

  yield* db.slackImport.update({ where: { id: importId }, data: snapshotTeamFields(team) });
  yield* applySlackWorkspaceLogo({ importId });

  const conversations = Chunk.toReadonlyArray(
    yield* slack.listConversations(token).pipe(Stream.runCollect),
  );
  const window = activityWindow(yield* Clock.currentTimeMillis, windowDays);
  const fetchedMembers = yield* Ref.make(HashMap.empty<string, ReadonlyArray<string>>());
  const knownBots = yield* Ref.make(HashSet.empty<string>());
  const membersFetched = yield* Deferred.make<void>();

  const probeTargets = Effect.all([Ref.get(fetchedMembers), Ref.get(knownBots)]).pipe(
    Effect.map(([members, bots]) =>
      probeOrder(
        Array.map(conversations, (conversation) =>
          conversationToSweepChannel(
            conversation,
            Option.getOrElse(HashMap.get(members, conversation.id), () => []),
          ),
        ),
        bots,
      ),
    ),
  );
  const [, people, sweep] = yield* Effect.all(
    [
      snapshotChannels({ importId, token, conversations, fetchedMembers, membersFetched }),
      snapshotPeople({ importId, organizationId, token }).pipe(
        Effect.tap((listed) => Ref.set(knownBots, botUserIdsOf(listed))),
      ),
      sweepActivity({
        token,
        window,
        targets: probeTargets,
        closes: Deferred.await(membersFetched).pipe(
          Effect.zipRight(Effect.sleep(SLACK_ACTIVITY_SWEEP_GRACE)),
        ),
      }),
    ],
    { concurrency: "unbounded" },
  );

  const sharing = Array.map(conversations, ({ id, sharedTeamIds }) => ({
    slackChannelId: id,
    sharedWithTeamIds: Array.filter(sharedTeamIds, (teamId) => teamId !== team.id),
  }));

  yield* mergeChannelSharing({ importId, channels: sharing });
  yield* recordSharedTeams({
    importId,
    teamIds: Array.flatMap(sharing, ({ sharedWithTeamIds }) => sharedWithTeamIds),
  });
  yield* recordActivitySweep({
    importId,
    window,
    outcome: sweep,
    slackChannelIds: Array.map(conversations, ({ id }) => id),
    botUserIds: botUserIdsOf(people),
  });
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

  const searchable = yield* importGrantsSearch(importId);

  if (!searchable) {
    yield* failImport({
      importId,
      stage: "snapshot",
      code: "slackScopeMissing",
      track: "snapshot",
    });
    return;
  }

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
