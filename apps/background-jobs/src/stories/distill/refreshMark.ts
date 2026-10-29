import type { NowRefreshMarkOptions, WriteNowRefreshMarkOptions } from "./types.ts";
import { Array, DateTime, Duration, Effect, Option } from "effect";
import { tryRedis } from "#lib/notifications/redis";
import { STORY_NOW_REFRESH_MARK_TTL } from "./contract.ts";

const refreshMarkKey = (storyId: string) =>
  `reintersect::stories::distill::{${storyId}}::nowRefresh`;

export const nowRefreshMark = ({ cause, lastActivityAt, nowChangedAt }: NowRefreshMarkOptions) =>
  Array.join(
    [
      cause,
      DateTime.formatIso(lastActivityAt),
      Option.match(nowChangedAt, { onNone: () => "", onSome: DateTime.formatIso }),
    ],
    "|",
  );

const markUnavailable =
  (storyId: string) =>
  ({ _tag }: { readonly _tag: string }) =>
    Effect.logWarning("Couldn't reach a story's last Now refresh", { storyId, error: _tag });

export const readNowRefreshMark = (storyId: string) =>
  tryRedis((client) => client.get(refreshMarkKey(storyId))).pipe(
    Effect.map(Option.fromNullable),
    Effect.catchTag("RedisError", (error) =>
      Effect.as(markUnavailable(storyId)(error), Option.none<string>()),
    ),
  );

export const writeNowRefreshMark = ({ storyId, mark }: WriteNowRefreshMarkOptions) =>
  tryRedis((client) =>
    client.set(refreshMarkKey(storyId), mark, "PX", Duration.toMillis(STORY_NOW_REFRESH_MARK_TTL)),
  ).pipe(Effect.asVoid, Effect.catchTag("RedisError", markUnavailable(storyId)));
