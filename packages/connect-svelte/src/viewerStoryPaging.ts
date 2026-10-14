// i18n-ignore-file: story fixture content stands in for user-authored posts and names
import type {
  ViewChatRow,
  ViewConversationSummary,
  ViewerChatPageParam,
  ViewerIndexPageParam,
  ViewerListEntry,
  ViewerReplyPageParam,
  ViewReplyRow,
  ViewResources,
} from "./types";
import { Array, Match, Option } from "effect";
import { chatTargetKey } from "./viewerChat";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import { CONVERSATIONS, RESOLVED_EVENT, storySortPath, storyThread } from "./viewerStoryFixtures";

export const STORY_PAGE_SIZE = 12;

const STORY_LATENCY_MS = 450;

export type StoryMode = "seeded" | "fetched" | "pending" | "failed";

interface StoryBoundsOptions {
  readonly ids: ReadonlyArray<string>;
  readonly anchorIndex: number;
  readonly cursor: string | undefined;
  readonly towardEnd: boolean;
}

const storyBounds = ({ ids, anchorIndex, cursor, towardEnd }: StoryBoundsOptions) => {
  if (anchorIndex >= 0) {
    const start = Math.max(0, anchorIndex - Math.floor(STORY_PAGE_SIZE / 2));
    return { start, end: Math.min(ids.length, start + STORY_PAGE_SIZE) };
  }
  if (cursor === undefined) return { start: 0, end: Math.min(ids.length, STORY_PAGE_SIZE) };

  const position = Number(cursor);

  return towardEnd
    ? { start: position, end: Math.min(ids.length, position + STORY_PAGE_SIZE) }
    : { start: Math.max(0, position - STORY_PAGE_SIZE), end: position };
};

interface StoryWindowOptions {
  readonly ids: ReadonlyArray<string>;
  readonly around: string | undefined;
  readonly cursor: string | undefined;
  readonly towardEnd: boolean;
}

const storyWindow = ({ ids, around, cursor, towardEnd }: StoryWindowOptions) => {
  const anchorIndex = around === undefined ? -1 : ids.indexOf(around);
  const { start, end } = storyBounds({ ids, anchorIndex, cursor, towardEnd });

  return {
    start,
    end,
    startCursor: start > 0 ? String(start) : null,
    endCursor: end < ids.length ? String(end) : null,
    anchorId: anchorIndex >= 0 ? (around ?? null) : null,
  };
};

export interface StoryConversationPageOptions {
  readonly conversations: ReadonlyArray<ViewConversationSummary>;
  readonly param: ViewerIndexPageParam;
  readonly resources?: ViewResources;
}

export const storyConversationPage = ({
  conversations,
  param,
  resources = EMPTY_VIEWER_RESOURCES,
}: StoryConversationPageOptions) => {
  const page = storyWindow({
    ids: Array.map(conversations, ({ id }) => id),
    around: param.around,
    cursor: param.cursor,
    towardEnd: param.direction !== "newer",
  });

  return {
    items: conversations.slice(page.start, page.end),
    newerCursor: page.startCursor,
    olderCursor: page.endCursor,
    anchorId: page.anchorId,
    resources,
  };
};

export interface StoryReplyPageOptions {
  readonly rows: ReadonlyArray<ViewReplyRow>;
  readonly param: ViewerReplyPageParam;
  readonly resources?: ViewResources;
}

export const storyReplyPage = ({
  rows,
  param,
  resources = EMPTY_VIEWER_RESOURCES,
}: StoryReplyPageOptions) => {
  const page = storyWindow({
    ids: Array.map(rows, ({ id }) => id),
    around: param.around,
    cursor: param.cursor,
    towardEnd: param.direction !== "backward",
  });

  return {
    items: rows.slice(page.start, page.end),
    previousCursor: page.startCursor,
    nextCursor: page.endCursor,
    anchorId: page.anchorId,
    resources,
  };
};

export interface StoryChatPageOptions {
  readonly rows: ReadonlyArray<ViewChatRow>;
  readonly param: ViewerChatPageParam;
  readonly entry?: ViewerListEntry;
  readonly resources?: ViewResources;
}

export const storyChatPage = ({
  rows,
  param,
  entry = "end",
  resources = EMPTY_VIEWER_RESOURCES,
}: StoryChatPageOptions) => {
  const newest = entry === "end" && param.around === undefined && param.cursor === undefined;
  const page = storyWindow({
    ids: Array.map(rows, ({ id }) => id),
    around: Option.getOrUndefined(
      Option.flatMap(Option.fromNullable(param.around), (around) => chatTargetKey(rows, around)),
    ),
    cursor: newest ? String(rows.length) : param.cursor,
    towardEnd: !newest && param.direction !== "backward",
  });

  return {
    items: rows.slice(page.start, page.end),
    previousCursor: page.startCursor,
    nextCursor: page.endCursor,
    anchorId: page.anchorId === null ? null : (param.around ?? null),
    resources,
  };
};

export interface StoryResponseOptions<T> {
  readonly mode: StoryMode;
  readonly build: () => T;
}

export const storyResponse = <T>({ mode, build }: StoryResponseOptions<T>) =>
  Match.value(mode).pipe(
    Match.when("pending", () => new Promise<T>(() => undefined)),
    Match.when("failed", () => Promise.reject<T>(new Error("Story request failed"))),
    Match.orElse(
      () => new Promise<T>((resolve) => setTimeout(() => resolve(build()), STORY_LATENCY_MS)),
    ),
  );

export const MANY_CONVERSATIONS: ReadonlyArray<ViewConversationSummary> = Array.map(
  Array.range(0, 59),
  (index) => {
    const base = Array.unsafeGet(CONVERSATIONS, index % CONVERSATIONS.length);

    return { ...base, id: `post_many_${index}`, title: `${base.title} #${index + 1}` };
  },
);

const PAGED_THREADS = Array.map(Array.range(0, 39), storyThread);

export const PAGED_REPLIES: ReadonlyArray<ViewReplyRow> = [
  ...Array.flatten(Array.take(PAGED_THREADS, 20)),
  { ...RESOLVED_EVENT, id: "event_paged_resolved", sortPath: storySortPath(20, 9999) },
  ...Array.flatten(Array.drop(PAGED_THREADS, 20)),
];
