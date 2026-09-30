import type { ConnectorComment, ConnectorMemoryEvent } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { resolvePublicRecapLinkPostIds } from "@reintersect/effect/calls";
import {
  integrationProviderOfTarget,
  isBotComment,
  isReintersectBotComment,
  REINTERSECT_BOT_IDENTITIES_KEY,
  reintersectBotIdentities,
  reintersectLinkPostId,
} from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { Array, Config, Effect, Option, pipe } from "effect";

const botIdentitiesOverride = Config.option(Config.string(REINTERSECT_BOT_IDENTITIES_KEY));

const commentLinks = (comment: ConnectorComment) => comment.links ?? [];

const eventBodyLinks = (event: ConnectorMemoryEvent) => {
  const fromComments = Array.flatMap(event.comments, commentLinks);

  return (
    event.bodyLinks ??
    Array.filter(event.reintersectLinks, (link) => !Array.contains(fromComments, link))
  );
};

export interface BindableConnectorPostIdsOptions {
  readonly event: ConnectorMemoryEvent;
  readonly organizationId: string;
}

export const bindableConnectorPostIds = Effect.fn("memory.connectorResources.bindableLinks")(
  function* ({ event, organizationId }: BindableConnectorPostIdsOptions) {
    const db = yield* PrismaService;

    if (event.archived === true) return Array.empty<string>();

    const identities = reintersectBotIdentities(yield* botIdentitiesOverride);
    const ownComment = yield* db.connectorWriteBack
      .findUnique({
        where: {
          organizationId_provider_externalRef: {
            organizationId,
            provider: integrationProviderOfTarget(event.provider),
            externalRef: event.externalRef,
          },
        },
        select: { commentId: true },
      })
      .pipe(Effect.map(Option.fromNullable));
    const withheld = (comment: ConnectorComment) =>
      isBotComment(comment) ||
      isReintersectBotComment({ comment, identities, provider: event.provider }) ||
      Option.exists(ownComment, ({ commentId }) => comment.id === commentId);

    const links = [
      ...eventBodyLinks(event),
      ...Array.flatMap(event.comments, (comment) =>
        withheld(comment) ? Array.empty<string>() : commentLinks(comment),
      ),
    ];
    const shared = yield* resolvePublicRecapLinkPostIds({
      links,
      shareOrigin: shareUrl,
      organizationId,
    });

    return pipe(
      links,
      Array.filterMap(reintersectLinkPostId),
      Array.appendAll(shared),
      Array.dedupe,
    );
  },
);
