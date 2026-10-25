import type { SlackError } from "@reintersect/effect/errors";
import type { TiptapToSlackOptions } from "@reintersect/tiptap/server";
import type { Outgoing } from "#connect/slack/render";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { shareUrl } from "@reintersect/effect/utils";
import { sanitizeViewerDocument, tiptapToSlack } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option } from "effect";
import { withLiveBlockSummaries } from "#connect/blocks/summaries";
import { loadChatUserIds } from "#connect/chat/mentions";
import { renderWithinBudget } from "#connect/chat/standInClip";
import { withConversationLinks, withMomentLinks } from "#connect/chat/standInLinks";
import { repairBeforeSanitize } from "#connect/chat/standInRepair";
import { hasVisibleContent, messageStandIn, standInDocument } from "#connect/chat/standIns";
import { outgoingViewUrl } from "#connect/messages/links";
import { loadSlackRenderResources } from "#connect/slack/renderResources";
import { loadSlackDocumentScope, slackCardUrl } from "#connect/slack/renderScope";
import { contentHash } from "#connect/transform";
import { documentVoiceMemoStandIns } from "#voiceMemos/headlines";

const SLACK_GLYPH_BASE_URL = new URL("/slack", shareUrl).toString();

const CONTENT_REFUSAL_CODES: ReadonlyArray<string> = [
  "invalid_blocks",
  "invalid_blocks_format",
  "msg_too_long",
  "msg_blocks_too_long",
  "no_text",
];

const platformCode = (error: SlackError) =>
  error._tag === "SlackApiError" && error.cause._tag === "SlackPlatformCause"
    ? Option.some(error.cause.code)
    : Option.none();

export const isInvalidBlocks = (error: SlackError) =>
  Option.contains(platformCode(error), "invalid_blocks");

export const isContentRefusal = (error: SlackError) =>
  Option.exists(platformCode(error), (code) => Array.contains(CONTENT_REFUSAL_CODES, code));

const renderForSlack = (options: TiptapToSlackOptions) => {
  const rendering = tiptapToSlack(options);
  const blocks = Array.map(rendering.blocks, (block) => ({ ...block }));

  return {
    text: rendering.text,
    blocks,
    hash: contentHash({ text: rendering.text, blocks }),
    truncated: rendering.truncated,
  };
};

export type SlackOutgoingRendering = Omit<ReturnType<typeof renderForSlack>, "truncated">;

export interface RenderOutgoingOptions {
  readonly context: SlackDeliveryContext;
  readonly outgoing: Outgoing;
}

export const renderOutgoing = Effect.fn("connect.slack.renderOutgoing")(function* ({
  context,
  outgoing,
}: RenderOutgoingOptions) {
  const viewUrl = yield* outgoingViewUrl({
    connection: context.connection,
    sourcePeerId: context.sourcePeer.id,
    outgoing,
  });
  const standInUrl = slackCardUrl(viewUrl);
  const live = yield* withLiveBlockSummaries({
    postId: outgoing.rootPostId,
    commentId: outgoing.kind === "post" ? null : outgoing.originRowId,
    content: outgoing.content,
  });
  const repaired = repairBeforeSanitize(live);
  const repairedTitle = Option.map(outgoing.title, repairBeforeSanitize);
  const sourceDocuments = [...Option.toArray(repairedTitle), repaired];
  const scoped = yield* loadSlackDocumentScope({ context, documents: sourceDocuments });

  const title = Option.map(repairedTitle, (document) =>
    sanitizeViewerDocument(scoped.scope, document),
  );
  const body = sanitizeViewerDocument(scoped.scope, repaired);
  const voiceMemos = yield* documentVoiceMemoStandIns({
    teamId: scoped.scope.teamId,
    documents: [body],
  });
  const shown = standInDocument({
    document: withConversationLinks({
      document: body,
      conversationUrl: scoped.scope.conversationUrl,
    }),
    viewUrl: standInUrl,
    provider: "slack",
    voiceMemos,
    titled: Option.exists(title, hasVisibleContent),
  });
  const documents = [...Option.toArray(title), shown];

  const resources = yield* loadSlackRenderResources({
    context,
    outgoing,
    sourceDocuments,
    documents,
    scoped,
    viewUrl,
  });
  const slackUserIds = yield* loadChatUserIds({ chatPeerId: context.targetPeer.id, documents });
  const content = withMomentLinks({ document: shown, viewUrl, files: resources.files });
  const options = {
    type: outgoing.kind === "post" ? "posts" : "comments",
    content,
    title: Option.getOrUndefined(title),
    viewUrl,
    resources,
    glyphBaseUrl: SLACK_GLYPH_BASE_URL,
    mentionUser: ({ id }) => HashMap.get(slackUserIds, id),
  } satisfies TiptapToSlackOptions;
  const fitted = (safeBlocks: boolean) =>
    renderWithinBudget({
      document: content,
      provider: "slack",
      viewUrl: standInUrl,
      render: (clipped) => renderForSlack({ ...options, content: clipped, safeBlocks }),
    });
  const full = fitted(false);

  return {
    full,
    safe: fitted(true),
    standIn: {
      ...renderForSlack({
        type: options.type,
        content: messageStandIn(standInUrl),
        viewUrl,
        safeBlocks: true,
      }),
      hash: full.hash,
    },
  };
});

type SlackOutgoingRenderings = Effect.Effect.Success<ReturnType<typeof renderOutgoing>>;

export const isRenderedHash = (renderings: SlackOutgoingRenderings, hash: string | null) =>
  hash === renderings.full.hash || hash === renderings.safe.hash;
