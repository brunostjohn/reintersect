import type { ActorIdentityRow } from "@reintersect/database";
import type { PublicLink } from "@reintersect/database/generatedClient";
import type { PublicChatConversationPayload } from "@reintersect/effect/types";
import type { FrozenOpening } from "./chatFreeze";
import type { PublicCardRow } from "./conversationCard";
import {
  PublicLinkNotShareableError,
  PublicLinkUnavailableError,
} from "@reintersect/effect/errors";
import { Array, Effect, HashSet, Option, String } from "effect";
import { collectViewNodes } from "#connect/viewNodes";
import { toViewAuthor, viewTitle } from "#connect/viewSummary";
import { hasBody, OPEN_QUESTION_MAX_LENGTH, questionOnly } from "./chatBody";
import { loadOpeningFiles } from "./chatFiles";
import { freezeChat } from "./chatFreeze";
import { countPublicMessages, loadPublicConversationEvents, loadQuotedMessages } from "./chatRows";
import { loadRunCards } from "./chatRuns";
import {
  cardDecision,
  loadAgreedBy,
  loadPublicCard,
  openQuestionIds,
  toPublicCard,
} from "./conversationCard";
import { conversationItems } from "./conversationItems";
import { publicChatContext } from "./viewContext";

interface LoadOpeningOptions {
  readonly card: PublicCardRow;
  readonly organizationId: string;
}

const loadOpening = Effect.fn("publicLinks.snapshot.opening")(function* ({
  card: { post },
  organizationId,
}: LoadOpeningOptions) {
  if (post.fromChat || !hasBody(post.content)) return Option.none<FrozenOpening>();

  const [title, files] = yield* Effect.all(
    [
      viewTitle(post),
      loadOpeningFiles({
        postId: post.id,
        organizationId,
        content: post.content,
        author: post.author,
      }),
    ],
    { concurrency: 2 },
  );

  return Option.some<FrozenOpening>({
    postId: post.id,
    title,
    author: post.author,
    createdAt: post.createdAt,
    content: post.content,
    files,
  });
});

const quotedReplyIds = (documents: ReadonlyArray<unknown>) =>
  Array.filterMap(collectViewNodes(documents).quotes, (source) =>
    Option.liftPredicate(source.id, () => source.kind === "reply"),
  );

export interface BuildChatConversationSnapshotOptions {
  readonly link: Pick<PublicLink, "postId" | "organizationId" | "shape">;
  readonly token: string;
}

export const buildChatConversationSnapshot = Effect.fn("publicLinks.snapshot.chatConversation")(
  function* ({ link, token }: BuildChatConversationSnapshotOptions) {
    const { organizationId } = link;
    const whole = link.shape === "whole";

    const postId = yield* Option.fromNullable(link.postId).pipe(
      Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
    );

    yield* Effect.annotateCurrentSpan({ "post.id": postId, "publicLink.shape": link.shape });

    const card = yield* loadPublicCard({ postId, organizationId });
    const context = yield* publicChatContext({
      kind: "chatConversation",
      teamId: card.teamId,
      postId: Option.some(postId),
      token,
    });
    const { events, replyCount, omitted } = yield* Effect.if(whole, {
      onTrue: () => loadPublicConversationEvents(postId),
      onFalse: () =>
        Effect.map(countPublicMessages(postId), (count) => ({
          events: [],
          replyCount: count,
          omitted: 0,
        })),
    });

    if (card.post.fromChat && replyCount === 0)
      return yield* new PublicLinkNotShareableError({ reason: "no_conversation" });

    const rows = Array.filterMap(events, ({ reply }) => Option.fromNullable(reply));
    const pageIds = HashSet.fromIterable(Array.map(rows, ({ id }) => id));
    const decision = cardDecision(card);
    const questionIds = openQuestionIds(card);

    const [quoted, opening, runs, agreedBy] = yield* Effect.all(
      [
        loadQuotedMessages({
          postId,
          messageIds: Array.filter(
            [
              ...questionIds,
              ...quotedReplyIds(Option.toArray(Option.map(decision, ({ document }) => document))),
            ],
            (id) => !HashSet.has(pageIds, id),
          ),
        }),
        whole ? loadOpening({ card, organizationId }) : Effect.succeedNone,
        loadRunCards({ rows, organizationId }),
        loadAgreedBy(card),
      ],
      { concurrency: 4 },
    );
    const frozen = yield* freezeChat({
      context,
      rows,
      quoted,
      opening,
      decision,
      runs,
      postId: Option.some(postId),
    });

    const authorOf = (author: ActorIdentityRow) => toViewAuthor({ author, context });
    const askers = [...rows, ...quoted];
    const publicCard = yield* toPublicCard({
      card,
      agreedBy,
      questions: Array.filterMap(questionIds, (messageId) =>
        Option.filter(
          Option.map(
            Array.findFirst(askers, ({ id }) => id === messageId),
            ({ author }) => ({
              messageId,
              author,
              text: questionOnly(frozen.bodyFor(messageId), OPEN_QUESTION_MAX_LENGTH),
            }),
          ),
          ({ text }) => String.isNonEmpty(text),
        ),
      ),
      messageCount: replyCount,
      pageUrl: context.links.conversationUrl(postId),
      authorOf,
    });

    const payload = (
      whole
        ? {
            shape: "whole",
            card: publicCard,
            opening: Option.getOrNull(frozen.opening),
            items: conversationItems({
              events,
              messages: frozen.messages,
              card: publicCard,
              authorOf,
            }),
            omitted,
            resources: frozen.resources,
          }
        : { shape: "outcome", card: publicCard, resources: frozen.resources }
    ) satisfies PublicChatConversationPayload;

    return { payload, media: frozen.media };
  },
);
