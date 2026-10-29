import type { LiveSchema, Query } from "@reintersect/database/zero";
import type { StoryRevisionReason } from "@reintersect/effect/schema";
import type { SessionCtx, WithMemberId } from "./types";
import { Array, Option, Order } from "effect";
import { passesStoryGate } from "./story";

export const STORY_UNREAD_LIMIT = 100;

const STORY_UNDO_ONLY_REVISION_REASONS = [
  "agentPrompt",
  "steer",
] as const satisfies ReadonlyArray<StoryRevisionReason>;

export const storyHistoryRevisions = <TReturn, TPinned extends string = never>(
  revision: Query<"storyRevision", LiveSchema, TReturn, TPinned>,
) =>
  revision
    .where("reason", "NOT IN", [...STORY_UNDO_ONLY_REVISION_REASONS])
    .where("summary", "!=", "");

export const othersStoryPhaseChanges =
  (ctx: WithMemberId) =>
  <TReturn, TPinned extends string = never>(
    change: Query<"storyPhaseChange", LiveSchema, TReturn, TPinned>,
  ) =>
    change
      .where(({ cmp, or }) => or(cmp("memberId", "IS", null), cmp("memberId", "!=", ctx.memberId)))
      .orderBy("at", "desc")
      .orderBy("id", "desc");

export const withStoryReadSignals =
  (ctx: SessionCtx) =>
  <TReturn, TPinned extends string = never>(story: Query<"story", LiveSchema, TReturn, TPinned>) =>
    story
      .related("memberReads", (read) => read.where("memberId", "=", ctx.memberId).one())
      .related("revisions", (revision) =>
        storyHistoryRevisions(revision)
          .where(passesStoryGate(ctx))
          .orderBy("at", "desc")
          .orderBy("id", "desc")
          .limit(1),
      );

interface StoryReadMark {
  readonly readAt: number;
}

interface StoryChange {
  readonly at: number;
}

interface StoryPhaseChangeMark extends StoryChange {
  readonly memberId: string | null;
}

export interface StoryReadSignals {
  readonly createdAt: number;
  readonly readThroughAt: number | null;
  readonly memberReads: StoryReadMark | null | undefined;
  readonly revisions: ReadonlyArray<StoryChange>;
  readonly phaseChanges: ReadonlyArray<StoryPhaseChangeMark>;
}

export interface StoryReader {
  readonly memberId: string;
  readonly joinedAt: number;
}

interface StoryUnreadOptions {
  readonly story: StoryReadSignals;
  readonly reader: StoryReader;
}

interface StoryUnreadCountOptions {
  readonly stories: ReadonlyArray<StoryReadSignals>;
  readonly reader: StoryReader;
}

const latest = (times: ReadonlyArray<number>) =>
  Option.map(Option.liftPredicate(times, Array.isNonEmptyReadonlyArray), (all) =>
    Array.max(all, Order.number),
  );

const storyChangedAt = (story: StoryReadSignals, viewerId: string) =>
  latest([
    ...Array.map(story.revisions, ({ at }) => at),
    ...Array.map(
      Array.filter(story.phaseChanges, ({ memberId }) => memberId !== viewerId),
      ({ at }) => at,
    ),
  ]);

const storyReadSince = ({ story, reader }: StoryUnreadOptions) =>
  Option.match(Option.fromNullable(story.memberReads), {
    onSome: ({ readAt }) => readAt,
    onNone: () => Math.max(reader.joinedAt, story.createdAt, story.readThroughAt ?? 0),
  });

export const storyUnread = ({ story, reader }: StoryUnreadOptions) =>
  Option.exists(
    storyChangedAt(story, reader.memberId),
    (changedAt) => changedAt > storyReadSince({ story, reader }),
  );

export const storyUnreadCount = ({ stories, reader }: StoryUnreadCountOptions) =>
  Array.filter(stories, (story) => storyUnread({ story, reader })).length;

export const storyChangedSinceMark = (story: StoryReadSignals, viewerId: string) =>
  Option.match(Option.fromNullable(story.memberReads), {
    onNone: () => true,
    onSome: ({ readAt }) =>
      Option.exists(storyChangedAt(story, viewerId), (changedAt) => changedAt > readAt),
  });
