import type { DiscordReplyTarget, ViewerDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { DiscordDeliveryContext, DiscordOutgoing } from "#connect/discord/types";
import { PrismaService } from "@reintersect/database";
import { DiscordRequestError } from "@reintersect/effect/errors";
import { withConnectViewOpenedFrom } from "@reintersect/effect/schema";
import {
  convertToPlainText,
  sanitizeViewerDocument,
  tiptapToDiscord,
} from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { withLiveBlockSummaries } from "#connect/blocks/summaries";
import { loadChatUserIds } from "#connect/chat/mentions";
import { loadChatRenderResources } from "#connect/chat/renderResources";
import { loadChatDocumentScope } from "#connect/chat/renderScope";
import { renderWithinBudget } from "#connect/chat/standInClip";
import { withConversationLinks, withMomentLinks } from "#connect/chat/standInLinks";
import { repairBeforeSanitize } from "#connect/chat/standInRepair";
import { hasVisibleContent, messageStandIn, standInDocument } from "#connect/chat/standIns";
import {
  loadDiscordMedia,
  withoutAttachedMedia,
  withoutRemoteImages,
} from "#connect/discord/media";
import { discordReplyTarget, discordThreadName, discordUserIdOf } from "#connect/discord/names";
import { loadDiscordMessageLinks, withQuoteAuthors } from "#connect/discord/renderQuotes";
import { outgoingViewUrl } from "#connect/messages/links";
import { loadQuoteResources } from "#connect/slack/renderQuotes";
import { contentHash } from "#connect/transform";
import { documentVoiceMemoStandIns } from "#voiceMemos/headlines";

const CONTENT_REFUSAL_CODES: ReadonlyArray<number | null> = [40_005, 50_006, 50_035];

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
  const viewUrl = yield* outgoingViewUrl({
    connection: context.connection,
    sourcePeerId: context.sourcePeer.id,
    outgoing,
  });
  const standInUrl = discordCardUrl(viewUrl);
  const live = yield* withLiveBlockSummaries({
    postId: outgoing.rootPostId,
    commentId: outgoing.kind === "post" ? null : outgoing.originRowId,
    content: outgoing.content,
  });
  const repaired = repairBeforeSanitize(live);
  const repairedTitle = Option.map(outgoing.title, repairBeforeSanitize);
  const scoped = yield* loadChatDocumentScope({
    context,
    documents: [...Option.toArray(repairedTitle), repaired],
    cardUrl: discordCardUrl,
  });
  const links = yield* loadDiscordMessageLinks({ context, rowIds: scoped.conversationIds });

  const scope = {
    ...scoped.scope,
    conversationUrl: (postId) =>
      Option.getOrElse(HashMap.get(links, postId), () => scoped.scope.conversationUrl(postId)),
  } satisfies ViewerDocumentScope;
  const title = Option.map(repairedTitle, (document) => sanitizeViewerDocument(scope, document));
  const shownTitle = Option.filter(title, () => !context.forumLike);
  const body = sanitizeViewerDocument(scope, repaired);
  const voiceMemos = yield* documentVoiceMemoStandIns({ teamId: scope.teamId, documents: [body] });
  const shown = standInDocument({
    document: withConversationLinks({ document: body, conversationUrl: scope.conversationUrl }),
    viewUrl: standInUrl,
    provider: "discord",
    voiceMemos,
    titled: Option.exists(shownTitle, hasVisibleContent),
  });
  const documents = [...Option.toArray(title), shown];

  const resources = yield* loadChatRenderResources({
    context,
    outgoing,
    documents,
    scoped,
    viewUrl,
    cardUrl: discordCardUrl,
  });
  const discordUserIds = yield* loadChatUserIds({ chatPeerId: context.targetPeer.id, documents });
  const quotes = yield* loadQuoteResources({
    context,
    documents: [shown],
    links,
    cardUrl: discordCardUrl,
  });
  const threadName = yield* Effect.transposeMapOption(title, plainThreadName);
  const files = yield* loadDiscordMedia({ document: shown, files: resources.files });
  const contentWithoutMedia = withoutAttachedMedia(
    withoutRemoteImages(
      shown,
      Array.map(files, ({ id }) => id),
    ),
    Array.map(files, ({ id }) => id),
  );
  const type = outgoing.kind === "post" ? "posts" : "comments";
  const rendering = renderWithinBudget({
    document: withMomentLinks({
      document: withQuoteAuthors({ document: contentWithoutMedia, quotes }),
      viewUrl,
      files: resources.files,
    }),
    provider: "discord",
    viewUrl: standInUrl,
    render: (document) =>
      tiptapToDiscord({
        type,
        content: document,
        title: Option.getOrUndefined(shownTitle),
        viewUrl,
        resources,
        discordUserId: ({ id }) => HashMap.get(discordUserIds, id),
        replyingTo: Option.getOrUndefined(replyingTo),
      }),
  });
  const standIn = tiptapToDiscord({ type, content: messageStandIn(standInUrl), viewUrl });
  const content =
    Array.isNonEmptyArray(files) &&
    !hasVisibleContent(contentWithoutMedia) &&
    !Option.exists(shownTitle, hasVisibleContent) &&
    Option.isNone(replyingTo)
      ? ""
      : rendering.content;

  return {
    content,
    allowedMentionUserIds: rendering.allowedMentionUserIds,
    threadName,
    files,
    hash: contentHash({
      content,
      threadName: Option.getOrNull(threadName),
      files: Array.map(files, ({ id, name }) => ({ id, name })),
    }),
    standIn: {
      content: standIn.content,
      allowedMentionUserIds: standIn.allowedMentionUserIds,
      files: [],
    },
  };
});

export type DiscordOutgoingRendering = Effect.Effect.Success<
  ReturnType<typeof renderDiscordOutgoing>
>;

export type DiscordOutgoingBody = Pick<
  DiscordOutgoingRendering,
  "content" | "allowedMentionUserIds" | "files"
>;

const isContentRefusal = (error: unknown) =>
  error instanceof DiscordRequestError &&
  (error.status === 413 || Array.contains(CONTENT_REFUSAL_CODES, error.code));

export const sendOrStandIn = <A, E, R>(
  rendering: DiscordOutgoingRendering,
  send: (body: DiscordOutgoingBody) => Effect.Effect<A, E, R>,
) =>
  send(rendering).pipe(
    Effect.catchIf(isContentRefusal, () =>
      Effect.logWarning("Discord refused the message, sending its stand-in").pipe(
        Effect.zipRight(send(rendering.standIn)),
      ),
    ),
  );
