import type { ViewerDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { SlackDeliveryContext } from "#connect/slack/types";
import { withConnectViewOpenedFrom } from "@reintersect/effect/schema";
import { Effect, HashMap, Option } from "effect";
import { loadChatDocumentScope } from "#connect/chat/renderScope";
import { loadSlackMessageLinks, slackTeamDomain } from "#connect/slack/permalinks";

export type SlackScopeContext = Pick<
  SlackDeliveryContext,
  "connection" | "sourcePeer" | "targetPeer" | "installationId" | "channelId"
>;

export const slackCardUrl = (url: string) => withConnectViewOpenedFrom({ url, from: "slack_card" });

export interface SlackDocumentScopeOptions {
  readonly context: SlackScopeContext;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const loadSlackDocumentScope = Effect.fn("connect.slack.documentScope")(function* ({
  context,
  documents,
}: SlackDocumentScopeOptions) {
  const scoped = yield* loadChatDocumentScope({ context, documents, cardUrl: slackCardUrl });
  const domain = yield* slackTeamDomain(context.installationId);
  const slackLinks = yield* loadSlackMessageLinks({
    sourcePeerId: context.sourcePeer.id,
    targetPeerId: context.targetPeer.id,
    channelId: context.channelId,
    domain,
    rowIds: scoped.conversationIds,
  });

  return {
    ...scoped,
    scope: {
      ...scoped.scope,
      conversationUrl: (postId) =>
        Option.getOrElse(HashMap.get(slackLinks, postId), () =>
          scoped.scope.conversationUrl(postId),
        ),
    } satisfies ViewerDocumentScope,
    slackLinks,
  };
});
