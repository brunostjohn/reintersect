import type { CircleChatPaneEventRow } from "@reintersect/zero";
import type { RowContext } from "@/components/chat/model/rowSources";
import type { ChatMessageRow } from "@/components/chat/model/types";
import { CIRCLE_AGENT_ACTOR_ID } from "@reintersect/effect/schema";
import { Array, Option, pipe } from "effect";
import { paneMessageRow } from "@/components/chat/model/rows";

export const paneMessageCache = (context: RowContext) => {
  const cache = new WeakMap<CircleChatPaneEventRow, ChatMessageRow | null>();

  return (event: CircleChatPaneEventRow) => {
    if (cache.has(event)) return cache.get(event) ?? null;

    const row = paneMessageRow(event, context);
    cache.set(event, row);

    return row;
  };
};

export const latestPaneAgentMessageId = (events: ReadonlyArray<CircleChatPaneEventRow>) =>
  pipe(
    Array.findLast(events, ({ reply }) => reply?.authorId === CIRCLE_AGENT_ACTOR_ID),
    Option.flatMap(({ reply }) => Option.fromNullable(reply?.id)),
    Option.getOrNull,
  );
