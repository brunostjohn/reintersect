import type { ViewerChatRowView, ViewerListTarget } from "@reintersect/connect-svelte/types";
import { CONNECT_MESSAGE_PARAM } from "@reintersect/effect/schema/permalinkUrls";
import { parsePermalinkHash } from "@reintersect/effect/schema/replyPermalink";
import { Array, Option, pipe } from "effect";

export interface ConversationTargetOptions {
  readonly url: URL;
  readonly rows: ReadonlyArray<ViewerChatRowView>;
}

const hashMessageId = (hash: string) => {
  const permalink = parsePermalinkHash(hash);

  return permalink?.kind === "chatMessage" ? Option.some(permalink.messageId) : Option.none();
};

export const conversationTarget = ({ url, rows }: ConversationTargetOptions) =>
  pipe(
    hashMessageId(url.hash),
    Option.orElse(() => Option.fromNullable(url.searchParams.get(CONNECT_MESSAGE_PARAM))),
    Option.filter((messageId) =>
      Array.some(rows, (row) => row.kind === "message" && row.key === messageId),
    ),
    Option.map((key): ViewerListTarget => ({ key, placement: "center" })),
    Option.getOrNull,
  );
