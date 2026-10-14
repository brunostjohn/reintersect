import type { ActorIdentityRow } from "@reintersect/database";
import type { PublicDecisionPayload } from "@reintersect/effect/types";
import { PublicLinkNotShareableError } from "@reintersect/effect/errors";
import { Array, Effect, HashMap, Option } from "effect";
import { collectViewNodes } from "#connect/viewNodes";
import { toViewAuthor } from "#connect/viewSummary";
import { freezeChat } from "./chatFreeze";
import { loadQuotedMessages } from "./chatRows";
import { cardDecision, loadPublicCard, toPublicCard } from "./conversationCard";
import { publicChatContext } from "./viewContext";

export interface BuildChatDecisionSnapshotOptions {
  readonly postId: string;
  readonly organizationId: string;
  readonly token: string;
}

export const buildChatDecisionSnapshot = Effect.fn("publicLinks.snapshot.chatDecision")(function* ({
  postId,
  organizationId,
  token,
}: BuildChatDecisionSnapshotOptions) {
  const card = yield* loadPublicCard({ postId, organizationId });
  const context = yield* publicChatContext({
    kind: "decision",
    teamId: card.teamId,
    postId: Option.some(postId),
    token,
  });

  const pageUrl = context.links.conversationUrl(postId);
  const { title, startedBy, decision } = yield* toPublicCard({
    card,
    agreedBy: [],
    questions: [],
    messageCount: 0,
    pageUrl,
    authorOf: (author: ActorIdentityRow) => toViewAuthor({ author, context }),
  });
  const current = yield* Option.all({
    shown: Option.fromNullable(decision),
    frozen: cardDecision(card),
  }).pipe(
    Effect.catchTag(
      "NoSuchElementException",
      () => new PublicLinkNotShareableError({ reason: "no_decision" }),
    ),
  );

  const quoted = yield* loadQuotedMessages({
    postId,
    messageIds: Array.filterMap(collectViewNodes([current.frozen.document]).quotes, (source) =>
      Option.liftPredicate(source.id, () => source.kind === "reply"),
    ),
  });
  const frozen = yield* freezeChat({
    context,
    rows: [],
    quoted,
    opening: Option.none(),
    decision: Option.some(current.frozen),
    runs: HashMap.empty(),
    postId: Option.some(postId),
  });

  const payload = {
    decision: { ...current.shown, url: pageUrl },
    post: { title, author: startedBy },
    resources: frozen.resources,
  } satisfies PublicDecisionPayload;

  return { payload, media: frozen.media };
});
