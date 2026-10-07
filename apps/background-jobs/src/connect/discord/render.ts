import type { DiscordReplyTarget } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { DiscordDeliveryContext, DiscordOutgoing } from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { withConnectViewOpenedFrom } from "@reintersect/effect/schema";
import {
  convertToPlainText,
  sanitizeViewerDocument,
  tiptapToDiscord,
} from "@reintersect/tiptap/server";
import { Effect, HashMap, Option } from "effect";
import { loadChatUserIds } from "#connect/chat/mentions";
import { loadChatRenderResources } from "#connect/chat/renderResources";
import { loadChatDocumentScope } from "#connect/chat/renderScope";
import { discordReplyTarget, discordThreadName, discordUserIdOf } from "#connect/discord/names";
import { conversationViewUrl } from "#connect/slack/render";
import { contentHash } from "#connect/transform";

export const discordCardUrl = (url: string) =>
  withConnectViewOpenedFrom({ url, from: "discord_card" });

export interface DiscordReplyingToOptions {
  readonly discordPeerId: string;
  readonly outgoing: DiscordOutgoing;
  readonly rootObjectId: string;
  readonly before: Option.Option<{ readonly id: string; readonly createdAt: Date }>;
}

export const discordReplyingTo = Effect.fn("connect.discord.replyingTo")(function* ({
  discordPeerId,
  outgoing,
  rootObjectId,
  before,
}: DiscordReplyingToOptions) {
  const db = yield* PrismaService;

  const anchorUserId = discordUserIdOf(outgoing.rootAuthor, discordPeerId);

  if (outgoing.kind === "post") return Option.none<DiscordReplyTarget>();
  if (Option.isSome(outgoing.repliesTo)) {
    return Option.some(discordReplyTarget(outgoing.repliesTo.value, discordPeerId));
  }
  if (Option.isNone(anchorUserId)) return Option.none<DiscordReplyTarget>();

  const earlier = yield* db.connectReplica.count({
    where: {
      peerId: discordPeerId,
      chatMessageId: { not: null },
      object: { rootObjectId, kind: "reply", originPeerId: { not: discordPeerId } },
      ...Option.match(before, {
        onNone: () => ({}),
        onSome: ({ id, createdAt }) => ({ id: { not: id }, createdAt: { lt: createdAt } }),
      }),
    },
  });

  return Option.liftPredicate(
    { name: outgoing.rootAuthor.name, userId: anchorUserId } satisfies DiscordReplyTarget,
    () => earlier === 0,
  );
});

const plainThreadName = (title: JSONContent) =>
  convertToPlainText("title", title).pipe(
    Effect.catchTag("ConvertToTextError", () => Effect.succeed("")),
    Effect.map(discordThreadName),
  );

export interface RenderDiscordOutgoingOptions {
  readonly context: DiscordDeliveryContext;
  readonly outgoing: DiscordOutgoing;
  readonly replyingTo: Option.Option<DiscordReplyTarget>;
}

export const renderDiscordOutgoing = Effect.fn("connect.discord.renderOutgoing")(function* ({
  context,
  outgoing,
  replyingTo,
}: RenderDiscordOutgoingOptions) {
  const viewUrl = yield* conversationViewUrl({
    connection: context.connection,
    sourcePeerId: context.sourcePeer.id,
    rootPostId: outgoing.rootPostId,
  });
  const scoped = yield* loadChatDocumentScope({
    context,
    documents: [...Option.toArray(outgoing.title), outgoing.content],
    cardUrl: discordCardUrl,
  });

  const content = sanitizeViewerDocument(scoped.scope, outgoing.content);
  const title = Option.map(outgoing.title, (document) =>
    sanitizeViewerDocument(scoped.scope, document),
  );
  const documents = [...Option.toArray(title), content];

  const resources = yield* loadChatRenderResources({
    context,
    outgoing,
    documents,
    scoped,
    viewUrl,
    cardUrl: discordCardUrl,
  });
  const discordUserIds = yield* loadChatUserIds({ chatPeerId: context.targetPeer.id, documents });
  const threadName = yield* Effect.transposeMapOption(title, plainThreadName);
  const rendering = tiptapToDiscord({
    type: outgoing.kind === "post" ? "posts" : "comments",
    content,
    title: context.forumLike ? undefined : Option.getOrUndefined(title),
    viewUrl,
    resources,
    discordUserId: ({ id }) => HashMap.get(discordUserIds, id),
    replyingTo: Option.getOrUndefined(replyingTo),
  });

  return {
    content: rendering.content,
    allowedMentionUserIds: rendering.allowedMentionUserIds,
    threadName,
    hash: contentHash({ content: rendering.content, threadName: Option.getOrNull(threadName) }),
  };
});

export type DiscordOutgoingRendering = Effect.Effect.Success<
  ReturnType<typeof renderDiscordOutgoing>
>;
