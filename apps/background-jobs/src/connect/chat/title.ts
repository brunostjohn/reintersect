import type { ConnectBurstStatePayload } from "@reintersect/database";
import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { ChatTitleAnchor, ChatTitleSource, GeneratedChatTitle } from "#connect/chat/types";
import type { AddJobError, GetQueueError } from "#exports/errors/index";
import { PrismaService, PrismaTransactionClientService } from "@reintersect/database";
import { snowflakeToMs } from "@reintersect/discord-export";
import { isConnectChatProvider } from "@reintersect/effect/schema";
import { withAiTrace } from "@reintersect/effect/services";
import { markConnectApply } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Match, Option } from "effect";
import { withImportAiPrivacy } from "#chatImport/aiPrivacy";
import { validTitleDocument } from "#chatImport/promotionContent";
import { generateVoiceTitle, voiceTitlesActive } from "#chatImport/titleVoiceModel";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { hasReintersectReply, lockChatPeer } from "#connect/chat/burst";
import { loadChatTitleSource } from "#connect/chat/titleSource";
import { CHAT_TITLE_SETTLE } from "#connect/chat/types";
import { slackTsDate } from "#connect/slack/event";
import { contentHash } from "#connect/transform";
import { SearchSyncScheduler } from "#services/searchSync";

const messageTime = (provider: ConnectChatProvider, messageId: string) =>
  Match.value(provider).pipe(
    Match.when("slack", () => slackTsDate(messageId).getTime()),
    Match.when("discord", () => snowflakeToMs(messageId)),
    Match.exhaustive,
  );

const lastJoinedAt = ({ provider, state }: ChatTitleAnchor) =>
  Array.reduce(state.memberIds, 0, (latest, id) => Math.max(latest, messageTime(provider, id)));

const loadTitleAnchor = Effect.fn("connect.chat.loadTitleAnchor")(function* (objectId: string) {
  const db = yield* PrismaService;

  const object = yield* db.connectObject.findUnique({
    where: { id: objectId },
    select: {
      kind: true,
      retractedAt: true,
      originPeer: {
        select: { id: true, kind: true, chatChannelId: true, chatChannelName: true },
      },
      replicas: {
        where: { state: "live" },
        orderBy: { createdAt: "asc" },
        select: { id: true, peerId: true, postId: true, burstState: true },
      },
    },
  });
  const chatPost = Option.filter(
    Option.fromNullable(object),
    ({ kind, retractedAt }) => kind === "post" && retractedAt === null,
  );

  return Option.flatMap(chatPost, ({ originPeer, replicas }) => {
    const origin = Array.findFirst(replicas, ({ peerId }) => peerId === originPeer.id);
    const anchor = Option.all({
      provider: Option.liftPredicate(originPeer.kind, isConnectChatProvider),
      replicaId: Option.map(origin, ({ id }) => id),
      state: Option.flatMap(origin, ({ burstState }) => Option.fromNullable(burstState)),
    });

    return Option.map(
      anchor,
      ({ provider, replicaId, state }): ChatTitleAnchor => ({
        chatPeerId: originPeer.id,
        provider,
        channelName: `#${originPeer.chatChannelName ?? originPeer.chatChannelId ?? provider}`,
        replicaId,
        state,
        sourcePostId: Array.findFirst(replicas, ({ postId }) => Option.fromNullable(postId)),
      }),
    );
  });
});

interface GenerateTitleOptions {
  readonly provider: ConnectChatProvider;
  readonly source: ChatTitleSource;
}

const generateTitle = Effect.fn("connect.chat.generateTitle")(function* ({
  provider,
  source: { postId, teamId, orgId, input },
}: GenerateTitleOptions) {
  const generated = yield* generateVoiceTitle({ postId, input }).pipe(
    withAiTrace({
      name: `connect_${provider}_title`,
      sessionId: postId,
      groups: { organization: orgId, team: teamId },
      properties: { feature: `connect_${provider}_title`, post_id: postId, team_id: teamId },
    }),
    withImportAiPrivacy(provider),
    Effect.map(({ title }) => title),
    Effect.catchTag("ChatImportTitleError", () =>
      Effect.logWarning("Kept the provisional title of a connected chat conversation", {
        postId,
        provider,
      }).pipe(Effect.as(Option.none<string>())),
    ),
  );
  const document = yield* Effect.transposeMapOption(generated, (text) =>
    Effect.option(validTitleDocument(text)),
  );

  return Option.all({ text: generated, document: Option.flatten(document) });
});

interface IsFrozenOptions {
  readonly objectId: string;
  readonly chatPeerId: string;
  readonly state: ConnectBurstStatePayload;
}

const isFrozen = ({ objectId, chatPeerId, state }: IsFrozenOptions) =>
  Effect.if(state.titled === true, {
    onTrue: () => hasReintersectReply(objectId, chatPeerId),
    onFalse: () => Effect.succeed(false),
  });

export interface RenameCopiesOptions {
  readonly objectId: string;
  readonly anchor: Pick<ChatTitleAnchor, "chatPeerId" | "replicaId" | "state">;
  readonly title: GeneratedChatTitle;
}

export const renameCopies = Effect.fn("connect.chat.renameCopies")(function* ({
  objectId,
  anchor: { chatPeerId, replicaId, state },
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
      yield* lockChatPeer(chatPeerId);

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
      if (yield* isFrozen({ objectId, chatPeerId, state: current.value })) {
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
        data: { burstState: { ...current.value, title: title.text, titled: true } },
        select: { id: true },
      });

      return { outcome: "renamed" as const, renamed: Array.map(owned, ({ id }) => id) };
    }),
  );
});

const syncRenamed = Effect.fn("connect.chat.syncRenamed")(function* (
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

export const retitleChatConversation = Effect.fn("connect.chat.retitle")(function* (
  objectId: string,
) {
  const active = yield* voiceTitlesActive;
  const now = yield* Clock.currentTimeMillis;

  if (!active) return "inactive" as const;

  const found = yield* loadTitleAnchor(objectId);

  if (Option.isNone(found)) return "missing" as const;

  const anchor = found.value;

  if (now - lastJoinedAt(anchor) < Duration.toMillis(CHAT_TITLE_SETTLE)) {
    return "unsettled" as const;
  }
  if (yield* isFrozen({ objectId, chatPeerId: anchor.chatPeerId, state: anchor.state })) {
    return "frozen" as const;
  }

  const source = yield* Effect.transposeMapOption(anchor.sourcePostId, (postId) =>
    loadChatTitleSource({
      postId,
      chatPeerId: anchor.chatPeerId,
      channelName: anchor.channelName,
    }),
  ).pipe(Effect.map(Option.flatten));

  if (Option.isNone(source)) return "missing" as const;

  const title = yield* generateTitle({ provider: anchor.provider, source: source.value });

  if (Option.isNone(title)) return "kept_provisional" as const;
  if (title.value.text === anchor.state.title) return "unchanged" as const;

  const { outcome, renamed } = yield* renameCopies({ objectId, anchor, title: title.value });

  yield* syncRenamed(renamed);

  return outcome;
});
