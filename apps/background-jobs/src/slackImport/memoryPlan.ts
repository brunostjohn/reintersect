import type { SlackMemoryWindow } from "#memory/slackArchiveSource";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, Order, pipe, Record } from "effect";
import {
  promotedSlackThreads,
  slackHumanMessageWhere,
  slackMemoryDay,
  slackThreadKey,
} from "#memory/slackArchiveSource";
import { SLACK_IMPORT_MEMORY_MAX_UNITS, SLACK_MEMORY_MIN_MESSAGES } from "#slackImport/constants";

export type SlackMemoryUnit =
  | { readonly kind: "post"; readonly key: string; readonly at: number; readonly postId: string }
  | {
      readonly kind: "window";
      readonly key: string;
      readonly at: number;
      readonly window: SlackMemoryWindow;
    };

const newestFirst = Order.combine(
  Order.mapInput(Order.reverse(Order.number), ({ at }: SlackMemoryUnit) => at),
  Order.mapInput(Order.string, ({ key }: SlackMemoryUnit) => key),
);

export const planSlackImportMemory = Effect.fn("slackImport.planMemory")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const posts = yield* db.slackArchiveMessage.findMany({
    where: { importId, postId: { not: null } },
    select: { postId: true, createdAt: true },
  });
  const promoted = yield* promotedSlackThreads(importId);
  const messages = yield* db.slackArchiveMessage.findMany({
    where: slackHumanMessageWhere(importId),
    select: { teamId: true, slackChannelId: true, threadTs: true, createdAt: true },
  });
  const loose = Array.filter(
    messages,
    ({ slackChannelId, threadTs }) =>
      threadTs === null || !HashSet.has(promoted, slackThreadKey(slackChannelId, threadTs)),
  );
  const windows = pipe(
    Array.groupBy(
      loose,
      ({ createdAt, slackChannelId, teamId }) =>
        `${teamId}:${slackChannelId}:${slackMemoryDay(createdAt)}`,
    ),
    Record.toEntries,
    Array.filter(([, group]) => group.length >= SLACK_MEMORY_MIN_MESSAGES),
    Array.map(([key, group]): SlackMemoryUnit => {
      const first = Array.headNonEmpty(group);

      return {
        kind: "window",
        key,
        at: Math.max(...Array.map(group, ({ createdAt }) => createdAt.getTime())),
        window: {
          day: slackMemoryDay(first.createdAt),
          slackChannelId: first.slackChannelId,
          teamId: first.teamId,
        },
      };
    }),
  );
  const postUnits = Array.filterMap(posts, ({ createdAt, postId }) =>
    Option.map(
      Option.fromNullable(postId),
      (id): SlackMemoryUnit => ({ kind: "post", key: id, at: createdAt.getTime(), postId: id }),
    ),
  );
  const ordered = Array.sort([...postUnits, ...windows], newestFirst);
  const units = Array.take(ordered, SLACK_IMPORT_MEMORY_MAX_UNITS);

  return {
    capped: ordered.length > units.length,
    posts: Array.filter(units, ({ kind }) => kind === "post").length,
    units,
    windows: Array.filter(units, ({ kind }) => kind === "window").length,
  };
});
