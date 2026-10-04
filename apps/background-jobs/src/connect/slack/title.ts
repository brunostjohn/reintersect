import type { ConnectBurstStatePayload } from "@reintersect/database";
import type { GeneratedSlackTitle, SlackTitleAnchor, SlackTitleSource } from "#connect/slack/types";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { withAiTrace } from "@reintersect/effect/services";
import { markConnectApply } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, pipe } from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { hasReintersectReply, lockSlackPeer } from "#connect/slack/burst";
import { slackTsDate } from "#connect/slack/event";
import { loadSlackTitleSource } from "#connect/slack/titleSource";
import { SLACK_TITLE_SETTLE } from "#connect/slack/types";
import { contentHash } from "#connect/transform";
import { SearchSyncScheduler } from "#services/searchSync";
import { validTitleDocument } from "#slackImport/promotionContent";
import { generateVoiceTitle, voiceTitlesActive } from "#slackImport/titleVoiceModel";

const lastJoinedAt = ({ memberTs }: ConnectBurstStatePayload) =>
  Array.reduce(memberTs, 0, (latest, ts) => Math.max(latest, slackTsDate(ts).getTime()));

const loadTitleAnchor = Effect.fn("connect.slack.loadTitleAnchor")(function* (objectId: string) {
  const db = yield* PrismaService;

  const object = yield* db.connectObject.findUnique({
    where: { id: objectId },
    select: {
      kind: true,
      retractedAt: true,
      originPeer: {
        select: { id: true, kind: true, slackChannelId: true, slackChannelName: true },
      },
      replicas: {
        where: { state: "live" },
        orderBy: { createdAt: "asc" },
        select: { id: true, peerId: true, postId: true, burstState: true },
      },
    },
  });
  const slackPost = Option.filter(
    Option.fromNullable(object),
    ({ kind, retractedAt, originPeer }) =>
      kind === "post" && retractedAt === null && originPeer.kind === "slack",
  );

  return Option.flatMap(slackPost, ({ originPeer, replicas }) =>
    pipe(
      Array.findFirst(replicas, ({ peerId }) => peerId === originPeer.id),
      Option.flatMap(({ id, burstState }) =>
        Option.map(Option.fromNullable(burstState), (state) => ({ replicaId: id, state })),
      ),
      Option.map(({ replicaId, state }) => ({
        slackPeerId: originPeer.id,
        channelName: `#${originPeer.slackChannelName ?? originPeer.slackChannelId ?? "slack"}`,
        replicaId,
        state,
        sourcePostId: Array.findFirst(replicas, ({ postId }) => Option.fromNullable(postId)),
      })),
    ),
  );
});

const generateTitle = Effect.fn("connect.slack.generateTitle")(function* ({
  postId,
  teamId,
  orgId,
  input,
}: SlackTitleSource) {
  const generated = yield* generateVoiceTitle({ postId, input }).pipe(
    withAiTrace({
      name: "connect_slack_title",
      sessionId: postId,
      groups: { organization: orgId, team: teamId },
      properties: { feature: "connect_slack_title", post_id: postId, team_id: teamId },
    }),
    Effect.map(({ title }) => title),
    Effect.catchTag("SlackImportTitleError", () =>
      Effect.logWarning("Kept the provisional title of a Slack conversation", { postId }).pipe(
        Effect.as(Option.none<string>()),
      ),
    ),
  );
  const document = yield* Effect.transposeMapOption(generated, (text) =>
    Effect.option(validTitleDocument(text)),
  );

  return Option.all({ text: generated, document: Option.flatten(document) });
});

interface RenameCopiesOptions {
  readonly objectId: string;
  readonly anchor: SlackTitleAnchor;
  readonly title: GeneratedSlackTitle;
}

const renameCopies = Effect.fn("connect.slack.renameCopies")(function* ({
  objectId,
  anchor: { slackPeerId, replicaId, state },
  title,
}: RenameCopiesOptions) {
  const db = yield* PrismaService;
  const writer = yield* CircleTimelineWriter;

  const systemTitle = yield* Effect.option(validTitleDocument(state.title));
  const systemHash = Option.map(systemTitle, contentHash);

  return yield* db.$transaction(
    Effect.gen(function* () {
      const tx = yield* Effect.serviceOptional(PrismaTransactionClientService).pipe(Effect.orDie);

      yield* markConnectApply;
      yield* lockSlackPeer(slackPeerId);

      const current = yield* db.connectReplica
        .findUnique({ where: { id: replicaId }, select: { burstState: true } })
        .pipe(
          Effect.map((row) =>
            Option.filter(
              Option.fromNullable(row?.burstState),
              (latest) => latest.title === state.title,
            ),
          ),
        );

      if (Option.isNone(current)) return { outcome: "superseded" as const, renamed: [] };
      if (yield* hasReintersectReply(objectId, slackPeerId)) {
        return { outcome: "frozen" as const, renamed: [] };
      }

      const copies = yield* db.connectReplica.findMany({
        where: { objectId, state: "live", postId: { not: null } },
        select: { post: { select: { id: true, title: true } } },
      });
      const owned = Array.filterMap(copies, ({ post }) =>
        Option.filter(Option.fromNullable(post), (copy) =>
          Option.contains(systemHash, contentHash(copy.title)),
        ),
      );

      yield* Effect.forEach(
        owned,
        ({ id }) => writer.renameConversation({ tx, postId: id, title: title.document }),
        { discard: true },
      );
      yield* db.connectReplica.update({
        where: { id: replicaId },
        data: { burstState: { ...current.value, title: title.text } },
        select: { id: true },
      });

      return { outcome: "renamed" as const, renamed: Array.map(owned, ({ id }) => id) };
    }),
  );
});

const syncRenamed = Effect.fn("connect.slack.syncRenamed")(function* (
  postIds: ReadonlyArray<string>,
) {
  const searchSync = yield* SearchSyncScheduler;

  const logFailure = (cause: AddJobError | GetQueueError) =>
    Effect.logWarning("Failed to schedule search sync for a renamed conversation", { cause });

  yield* Effect.forEach(
    postIds,
    (postId) =>
      searchSync
        .schedulePostSync(postId)
        .pipe(Effect.catchTags({ AddJobError: logFailure, GetQueueError: logFailure })),
    { discard: true },
  );
});

export const retitleSlackConversation = Effect.fn("connect.slack.retitle")(function* (
  objectId: string,
) {
  const active = yield* voiceTitlesActive;
  const now = yield* Clock.currentTimeMillis;

  if (!active) return "inactive" as const;

  const found = yield* loadTitleAnchor(objectId);

  if (Option.isNone(found)) return "missing" as const;

  const anchor = found.value;

  if (now - lastJoinedAt(anchor.state) < Duration.toMillis(SLACK_TITLE_SETTLE)) {
    return "unsettled" as const;
  }
  if (yield* hasReintersectReply(objectId, anchor.slackPeerId)) {
    return "frozen" as const;
  }

  const source = yield* Effect.transposeMapOption(anchor.sourcePostId, (postId) =>
    loadSlackTitleSource({
      postId,
      slackPeerId: anchor.slackPeerId,
      channelName: anchor.channelName,
    }),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isNone(source)) return "missing" as const;

  const title = yield* generateTitle(source.value);

  if (Option.isNone(title)) return "kept_provisional" as const;
  if (title.value.text === anchor.state.title) return "unchanged" as const;

  const { outcome, renamed } = yield* renameCopies({ objectId, anchor, title: title.value });

  yield* syncRenamed(renamed);

  return outcome;
});
