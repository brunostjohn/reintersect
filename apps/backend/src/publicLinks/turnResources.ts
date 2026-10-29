import type { ConnectViewResources } from "@reintersect/effect/schema";
import type { PublicChatTurn } from "@reintersect/effect/types";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { Array, HashSet, Option, Record } from "effect";
import { collectViewNodes } from "#connect/viewNodes";
import { markdownMentionKey, markdownMentions } from "#publicLinks/snapshot/chatMedia";

const mentionKeysOf = (turn: PublicChatTurn) =>
  turn._tag === "assistant"
    ? Array.flatMap(turn.parts, (part) =>
        part._tag === "text" ? Array.map(markdownMentions(part.markdown), markdownMentionKey) : [],
      )
    : [];

const promptOf = (turn: PublicChatTurn) =>
  turn._tag === "user" ? Option.some(turn.content) : Option.none();

export const keptTurnResources = (
  turns: ReadonlyArray<PublicChatTurn>,
  resources: ConnectViewResources,
) => {
  const mentions = HashSet.fromIterable(Array.flatMap(turns, mentionKeysOf));
  const references = HashSet.fromIterable(
    Array.map(
      collectViewNodes(Array.filterMap(turns, promptOf)).references,
      connectViewReferenceKey,
    ),
  );

  return {
    ...resources,
    mentions: Record.filter(resources.mentions, (_, key) => HashSet.has(mentions, key)),
    references: Record.filter(resources.references, (_, key) => HashSet.has(references, key)),
  } satisfies ConnectViewResources;
};
