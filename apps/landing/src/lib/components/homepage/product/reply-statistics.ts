import type { DemoPerson, DemoReply } from "./types";

interface ReplyStatisticsOptions {
  replies: readonly DemoReply[];
  replyReveals: readonly number[];
  nestedReply?: {
    author: DemoPerson;
    progress: number;
  };
  clarification?: {
    author: DemoPerson;
    progress: number;
  };
}

export const getVisibleReplyStatistics = ({
  replies,
  replyReveals,
  nestedReply,
  clarification,
}: ReplyStatisticsOptions) => {
  const visibleReplies = replies.filter((_, index) => (replyReveals[index] ?? 0) > 0);
  const visibleNestedReplies = nestedReply && nestedReply.progress > 0 ? [nestedReply.author] : [];
  const visibleClarifications =
    clarification && clarification.progress > 0 ? [clarification.author] : [];
  const authors = [
    ...visibleReplies.flatMap((reply, index) =>
      index === 0 ? [reply.author, ...visibleNestedReplies] : [reply.author],
    ),
    ...visibleClarifications,
  ];
  const commenters = authors
    .filter((person, index) => authors.findIndex((author) => author.id === person.id) === index)
    .map((person, index) => ({
      person,
      index,
      count: authors.filter((author) => author.id === person.id).length,
    }))
    .toSorted((left, right) => right.count - left.count || left.index - right.index)
    .slice(0, 3)
    .map(({ person }) => person);

  return {
    count: visibleReplies.length + visibleNestedReplies.length + visibleClarifications.length,
    commenters,
  };
};
