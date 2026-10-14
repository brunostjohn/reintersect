import type { PublicLink } from "@reintersect/database/generatedClient";
import type { PublicChatMessagePayload } from "@reintersect/effect/types";
import { PublicLinkUnavailableError } from "@reintersect/effect/errors";
import { Array, Effect, Option, pipe, String } from "effect";
import { viewTitle } from "#connect/viewSummary";
import { bodyExcerpt } from "./chatBody";
import { freezeChat } from "./chatFreeze";
import { loadPublicMessage } from "./chatRows";
import { loadRunCards } from "./chatRuns";
import { publicChatContext } from "./viewContext";

export const MESSAGE_LINK_TITLE_MAX_LENGTH = 120;

export interface BuildChatMessageSnapshotOptions {
  readonly link: Pick<PublicLink, "messageId" | "organizationId">;
  readonly token: string;
}

export const buildChatMessageSnapshot = Effect.fn("publicLinks.snapshot.chatMessage")(function* ({
  link,
  token,
}: BuildChatMessageSnapshotOptions) {
  const messageId = yield* Option.fromNullable(link.messageId).pipe(
    Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
  );

  yield* Effect.annotateCurrentSpan({ "message.id": messageId });

  const row = yield* loadPublicMessage({ messageId, organizationId: link.organizationId });
  const postId = Option.fromNullable(row.postId);
  const [context, runs] = yield* Effect.all(
    [
      publicChatContext({ kind: "chatMessage", teamId: row.teamId, postId, token }),
      loadRunCards({ rows: [row], organizationId: link.organizationId }),
    ],
    { concurrency: 2 },
  );
  const frozen = yield* freezeChat({
    context,
    rows: [row],
    quoted: [],
    opening: Option.none(),
    decision: Option.none(),
    runs,
    postId,
  });
  const message = yield* Array.head(frozen.messages).pipe(
    Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
  );
  const conversation = yield* Effect.transposeMapOption(Option.fromNullable(row.post), (post) =>
    pipe(
      Option.fromNullable(post.card?.titleText),
      Option.map(String.trim),
      Option.filter(String.isNonEmpty),
      Option.match({ onNone: () => viewTitle(post), onSome: (title) => Effect.succeed(title) }),
      Effect.map((title) => ({ title })),
    ),
  );

  const payload = {
    message,
    conversation: Option.getOrNull(conversation),
    resources: frozen.resources,
  } satisfies PublicChatMessagePayload;

  return {
    payload,
    media: frozen.media,
    title: bodyExcerpt(frozen.bodyFor(message.id), MESSAGE_LINK_TITLE_MAX_LENGTH),
  };
});
