import type { SlackConversation, SlackToken } from "@reintersect/effect/services";
import type { ChannelKindEvidenceRow } from "#chatImport/channelKind/evidence";
import type { ChatImportRow } from "#chatImport/types";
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
import { writeKindEvidence } from "#chatImport/channelKind/evidence";
import {
  mergeChannelSharing,
  refreshSnapshotCounts,
  upsertSnapshotChannels,
} from "#chatImport/channels";
import { chatModeFlag } from "#chatImport/chatMode";
import {
  SLACK_ACTIVITY_SWEEP_GRACE,
  SLACK_CHANNEL_MEMBERS_CONCURRENCY,
} from "#chatImport/constants";
import { upsertSnapshotPeople } from "#chatImport/people";
import { failImport, importToken, loadActiveImport, transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";
import { activityWindow } from "#chatImport/slack/activityEvidence";
import { importGrantsSearch } from "#chatImport/slack/activityProbe";
import { recordActivitySweep, sweepActivity } from "#chatImport/slack/activitySweep";
import { channelMembers } from "#chatImport/slack/channelMembers";
import { storeEmojiManifest } from "#chatImport/slack/emoji";
import { recordDetectedIntegrations } from "#chatImport/slack/integrations";
import { recordSharedTeams } from "#chatImport/slack/sharedTeams";
import {
  botUserIdsOf,
  conversationToSnapshotChannel,
  conversationToSweepChannel,
  probeOrder,
  snapshotTeamFields,
  userToSnapshotPerson,
} from "#chatImport/slack/snapshotMapping";
import { applySlackWorkspaceLogo } from "#chatImport/slack/workspaceImage";

interface SnapshotChannelsOptions {
  readonly importId: string;
  readonly token: SlackToken;
  readonly conversations: ReadonlyArray<SlackConversation>;
  readonly fetchedMembers: Ref.Ref<HashMap.HashMap<string, ReadonlyArray<string>>>;
  readonly membersFetched: Deferred.Deferred<void>;
}

const snapshotChannels = Effect.fn("chatImport.snapshotChannels")(function* ({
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
        Effect.tap(({ memberSourceIds }) =>
          Ref.update(fetchedMembers, HashMap.set(conversation.id, memberSourceIds)),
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

const snapshotPeople = Effect.fn("chatImport.snapshotPeople")(function* ({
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

const postingEvidence = ({ id, postingRestricted }: SlackConversation) =>
  Option.map(
    Option.fromNullable(postingRestricted),
    (restricted): ChannelKindEvidenceRow => ({
      sourceChannelId: id,
      postingRestricted: restricted,
      shape: null,
    }),
  );

const snapshotWorkspace = Effect.fn("chatImport.snapshotWorkspace")(function* ({
  id: importId,
  organizationId,
  windowDays,
}: ChatImportRow) {
  const db = yield* PrismaService;
  const slack = yield* Slack;
  const scheduling = yield* ChatImportScheduling;

  const token = yield* importToken(importId);
  const team = yield* slack.teamInfo(token);

  yield* db.chatImport.update({ where: { id: importId }, data: snapshotTeamFields(team) });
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
    sourceChannelId: id,
    sharedWithTeamIds: Array.filter(sharedTeamIds, (teamId) => teamId !== team.id),
  }));

  const chat = yield* chatModeFlag(organizationId);

  yield* mergeChannelSharing({ importId, channels: sharing });
  yield* recordSharedTeams({
    importId,
    teamIds: Array.flatMap(sharing, ({ sharedWithTeamIds }) => sharedWithTeamIds),
  });
  yield* writeKindEvidence({
    importId,
    evidence: chat ? Array.filterMap(conversations, postingEvidence) : [],
  });
  yield* recordActivitySweep({
    importId,
    window,
    outcome: sweep,
    sourceChannelIds: Array.map(conversations, ({ id }) => id),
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

export const runChatImportSnapshot = Effect.fn("chatImport.runSnapshot")(function* (
  importId: string,
) {
  const scheduling = yield* ChatImportScheduling;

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
      code: "scopeMissing",
      track: "snapshot",
    });
    return;
  }

  const revoked = failImport({
    importId,
    stage: "snapshot",
    code: "authRevoked",
    track: "snapshot",
  }).pipe(Effect.as(Option.none()));
  const counts = yield* snapshotWorkspace(active.value).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      SlackTokenInvalidError: () => revoked,
      ChatImportTokenMissingError: () => revoked,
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

  const completedAt = yield* Clock.currentTimeMillis;

  yield* transitionTrack({ importId, track: "proposal", from: ["idle"], to: "queued" });
  yield* scheduling.proposal({ importId, request: 0 });
  yield* scheduling.memberSuggestions({ importId, run: `snapshot-${completedAt}` });
});
