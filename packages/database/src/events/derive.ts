import { buildSortPath, deterministicUlid } from "#ulid";

export interface ReplyEventSource {
  id: string;
  createdAt: Date;
  repliesToId: string | null;
}

export interface ExistingReplyEvent {
  id: string;
  sortPath: string;
  replyId: string | null;
}

export interface DerivedReplyEvent {
  id: string;
  rootPostId: string;
  parentId: string | null;
  sortPath: string;
  replyId: string;
}

export interface FeedEventSource {
  id: string;
  createdAt: Date;
  appStreamId: string | null;
  promotedAt: Date | null;
}

export interface DerivedFeedEvent {
  activitySortPath: string;
  id: string;
  teamId: string;
  postId: string;
  sortPath: string;
}

interface DeriveReplyEventsOptions {
  rootPostId: string;
  comments: ReadonlyArray<ReplyEventSource>;
  existing?: ReadonlyArray<ExistingReplyEvent>;
}

const compareSources = (a: ReplyEventSource, b: ReplyEventSource): number => {
  const timeDelta = a.createdAt.getTime() - b.createdAt.getTime();
  if (timeDelta !== 0) {
    return timeDelta;
  }
  if (a.id === b.id) {
    return 0;
  }

  return a.id < b.id ? -1 : 1;
};

export const deriveReplyEvents = (options: DeriveReplyEventsOptions): DerivedReplyEvent[] => {
  const eventByReplyId = new Map<string, { id: string; sortPath: string }>();
  for (const event of options.existing ?? []) {
    if (event.replyId !== null) {
      eventByReplyId.set(event.replyId, { id: event.id, sortPath: event.sortPath });
    }
  }

  const derived: DerivedReplyEvent[] = [];
  const pending = [...options.comments].sort(compareSources);

  while (pending.length > 0) {
    const deferred: ReplyEventSource[] = [];

    for (const comment of pending) {
      if (eventByReplyId.has(comment.id)) {
        continue;
      }

      const parent = comment.repliesToId === null ? null : eventByReplyId.get(comment.repliesToId);
      if (comment.repliesToId !== null && parent === undefined) {
        deferred.push(comment);
        continue;
      }

      const id = deterministicUlid(comment.createdAt.getTime(), comment.id);
      const sortPath = buildSortPath(parent?.sortPath ?? null, id);
      eventByReplyId.set(comment.id, { id, sortPath });
      derived.push({
        id,
        rootPostId: options.rootPostId,
        parentId: parent?.id ?? null,
        sortPath,
        replyId: comment.id,
      });
    }

    if (deferred.length === pending.length) {
      throw new Error(
        `deriveReplyEvents: unresolvable parents for post ${options.rootPostId}: ${deferred
          .map(({ id }) => id)
          .join(", ")}`,
      );
    }

    pending.length = 0;
    pending.push(...deferred);
  }

  return derived;
};

interface DeriveFeedEventsOptions {
  teamId: string;
  posts: ReadonlyArray<FeedEventSource>;
  existing?: ReadonlyArray<{ postId: string | null }>;
}

export const deriveFeedEvents = (options: DeriveFeedEventsOptions): DerivedFeedEvent[] => {
  const existingPostIds = new Set(
    (options.existing ?? []).flatMap(({ postId }) => (postId === null ? [] : [postId])),
  );

  return options.posts
    .filter(({ appStreamId, promotedAt }) => appStreamId === null || promotedAt !== null)
    .filter(({ id }) => !existingPostIds.has(id))
    .map((post) => {
      const id = deterministicUlid(post.createdAt.getTime(), post.id);

      return { activitySortPath: id, id, teamId: options.teamId, postId: post.id, sortPath: id };
    });
};
