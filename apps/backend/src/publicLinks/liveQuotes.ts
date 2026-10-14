import type { ConnectViewResources } from "@reintersect/effect/schema";
import { Array, HashSet, Option, pipe, Record } from "effect";

const REPLY_QUOTE_PREFIX = "reply:";

const HIDDEN_QUOTE = { visible: false } as const;

const quotedReplyId = (key: string) =>
  pipe(
    Option.liftPredicate(key, (candidate) => candidate.startsWith(REPLY_QUOTE_PREFIX)),
    Option.map((candidate) => candidate.slice(REPLY_QUOTE_PREFIX.length)),
  );

export const quotedReplyIds = (resources: ConnectViewResources) =>
  Array.filterMap(Record.keys(resources.quotes), quotedReplyId);

export const hideDeletedQuotes = (
  resources: ConnectViewResources,
  live: HashSet.HashSet<string>,
) => ({
  ...resources,
  quotes: Record.map(resources.quotes, (quote, key) =>
    Option.exists(quotedReplyId(key), (id) => !HashSet.has(live, id)) ? HIDDEN_QUOTE : quote,
  ),
});
