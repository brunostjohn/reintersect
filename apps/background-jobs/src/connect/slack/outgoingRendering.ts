import type { SlackError } from "@reintersect/effect/errors";
import type { TiptapToSlackOptions } from "@reintersect/tiptap/server";
import type { Outgoing } from "#connect/slack/render";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { shareUrl } from "@reintersect/effect/utils";
import { sanitizeViewerDocument, tiptapToSlack } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { loadChatUserIds } from "#connect/chat/mentions";
import { conversationViewUrl } from "#connect/slack/render";
import { loadSlackRenderResources } from "#connect/slack/renderResources";
import { loadSlackDocumentScope } from "#connect/slack/renderScope";
import { contentHash } from "#connect/transform";

const SLACK_GLYPH_BASE_URL = new URL("/slack", shareUrl).toString();

export const isInvalidBlocks = (error: SlackError) =>
  error._tag === "SlackApiError" &&
  error.cause._tag === "SlackPlatformCause" &&
  error.cause.code === "invalid_blocks";

const renderForSlack = (options: TiptapToSlackOptions) => {
  const rendering = tiptapToSlack(options);
  const blocks = Array.map(rendering.blocks, (block) => ({ ...block }));

  return { text: rendering.text, blocks, hash: contentHash({ text: rendering.text, blocks }) };
};

export type SlackOutgoingRendering = ReturnType<typeof renderForSlack>;

export interface RenderOutgoingOptions {
  readonly context: SlackDeliveryContext;
  readonly outgoing: Outgoing;
}

export const renderOutgoing = Effect.fn("connect.slack.renderOutgoing")(function* ({
  context,
  outgoing,
}: RenderOutgoingOptions) {
  const viewUrl = yield* conversationViewUrl({
    connection: context.connection,
    sourcePeerId: context.sourcePeer.id,
    rootPostId: outgoing.rootPostId,
  });
  const sourceDocuments = [...Option.toArray(outgoing.title), outgoing.content];
  const scoped = yield* loadSlackDocumentScope({ context, documents: sourceDocuments });

  const content = sanitizeViewerDocument(scoped.scope, outgoing.content);
  const title = Option.map(outgoing.title, (document) =>
    sanitizeViewerDocument(scoped.scope, document),
  );

  const resources = yield* loadSlackRenderResources({
    context,
    outgoing,
    sourceDocuments,
    documents: [...Option.toArray(title), content],
    scoped,
    viewUrl,
  });
  const slackUserIds = yield* loadChatUserIds({
    chatPeerId: context.targetPeer.id,
    documents: [...Option.toArray(title), content],
  });
  const options = {
    type: outgoing.kind === "post" ? "posts" : "comments",
    content,
    title: Option.getOrUndefined(title),
    viewUrl,
    resources,
    glyphBaseUrl: SLACK_GLYPH_BASE_URL,
    mentionUser: ({ id }) => HashMap.get(slackUserIds, id),
  } satisfies TiptapToSlackOptions;

  return { full: renderForSlack(options), safe: renderForSlack({ ...options, safeBlocks: true }) };
});

type SlackOutgoingRenderings = Effect.Effect.Success<ReturnType<typeof renderOutgoing>>;

export const isRenderedHash = (renderings: SlackOutgoingRenderings, hash: string | null) =>
  hash === renderings.full.hash || hash === renderings.safe.hash;
