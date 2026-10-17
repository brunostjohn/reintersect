import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import { createContext, useCallback, useContext, useRef, useState } from "react";
import { CircleConnectionProvider } from "@/components/connect/CircleConnectionProvider";

export type Post = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;
export type ThreadBlocks = QueryResultType<typeof queries.hostedBlocks.thread>;
export type Reply = NonNullable<
  QueryResultType<typeof queries.events.conversationEvents>[number]["reply"]
>;

export const isInCircle = ({ appStreamId, promotedAt }: Pick<Post, "appStreamId" | "promotedAt">) =>
  !(appStreamId !== null && promotedAt === null);

export interface ThreadTarget {
  commentId: string;
  authorFirstName: string;
}

export interface QuoteDraft {
  key: string;
  node: JSONContent;
  excerpt: string;
}

export interface PostContextValue {
  post: Post;
  threadBlocks: ThreadBlocks;
  threadTarget: ThreadTarget | null;
  setThreadTarget: (target: ThreadTarget | null) => void;
  quoteDraft: QuoteDraft | null;
  setQuoteDraft: (draft: QuoteDraft | null) => void;
  getLastSeenSnapshot: (key: string, current: number | null | undefined) => number | null;
}

const PostContext = createContext<PostContextValue | null>(null);

export interface ThreadTargetState {
  threadTarget: ThreadTarget | null;
  setThreadTarget: (target: ThreadTarget | null) => void;
  threadSignal: number;
}

export const useThreadTargetState = (): ThreadTargetState => {
  const [state, setState] = useState({ signal: 0, target: null as ThreadTarget | null });
  const setThreadTarget = useCallback(
    (target: ThreadTarget | null) =>
      setState(({ signal }) => ({ signal: target === null ? signal : signal + 1, target })),
    [],
  );

  return { setThreadTarget, threadSignal: state.signal, threadTarget: state.target };
};

export interface PostProviderProps {
  post: Post | undefined;
  threadBlocks: ThreadBlocks;
  thread: ThreadTargetState;
  children: ReactNode;
}

export const PostProvider = ({ post, threadBlocks, thread, children }: PostProviderProps) => {
  const snapshots = useRef(new Map<string, number | null>());
  const { threadTarget, setThreadTarget } = thread;
  const [quoteDraft, setQuoteDraft] = useState<QuoteDraft | null>(null);

  const getLastSeenSnapshot = (key: string, current: number | null | undefined): number | null => {
    const existing = snapshots.current.get(key);
    if (existing !== undefined) return existing;
    const value = current ?? null;
    snapshots.current.set(key, value);
    return value;
  };

  const value = {
    getLastSeenSnapshot,
    quoteDraft,
    setQuoteDraft,
    setThreadTarget,
    threadBlocks,
    threadTarget,
  };

  return (
    <PostContext.Provider value={post === undefined ? null : { ...value, post }}>
      <CircleConnectionProvider teamId={post?.teamId}>{children}</CircleConnectionProvider>
    </PostContext.Provider>
  );
};

export const usePost = (): PostContextValue => {
  const value = useContext(PostContext);
  if (!value) throw new Error("usePost must be used within a PostProvider");
  return value;
};

export const useOptionalPost = () => useContext(PostContext)?.post;

export const useOptionalPostContext = () => useContext(PostContext);

export const useOptionalThreadBlocks = () => useContext(PostContext)?.threadBlocks;

const ReplyContext = createContext<Reply | null>(null);

export interface ReplyProviderProps {
  reply: Reply;
  children: ReactNode;
}

export const ReplyProvider = ({ reply, children }: ReplyProviderProps) => (
  <ReplyContext.Provider value={reply}>{children}</ReplyContext.Provider>
);

export const useReply = (): Reply => {
  const value = useContext(ReplyContext);
  if (!value) throw new Error("useReply must be used within a ReplyProvider");
  return value;
};
