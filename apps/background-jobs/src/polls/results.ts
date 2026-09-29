import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { getPolls } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect } from "effect";

interface PollResultDocument {
  readonly id: string;
  readonly content: JSONContent;
}

interface LoadPollResultsOptions {
  readonly postId: string;
  readonly documents: ReadonlyArray<PollResultDocument>;
}

export const loadPollResults = Effect.fn("polls.loadResults")(function* ({
  postId,
  documents,
}: LoadPollResultsOptions) {
  const db = yield* PrismaService;

  const pollIds = Array.dedupe(
    documents.flatMap(({ content }) => getPolls(content).map(({ id }) => id)),
  );
  if (pollIds.length === 0) return [];

  const observedAt = new Date(yield* Clock.currentTimeMillis);
  const polls = yield* db.poll.findMany({
    where: { id: { in: pollIds }, postId },
    include: {
      options: { orderBy: { position: "asc" } },
      votes: {
        include: {
          member: {
            select: { id: true, user: { select: { firstName: true, lastName: true, name: true } } },
          },
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      },
    },
  });

  const pollById = new Map(polls.map((poll) => [poll.id, poll]));

  return pollIds.flatMap((id) => {
    const poll = pollById.get(id);
    if (!poll) return [];
    const respondents = Array.dedupe(poll.votes.map(({ memberId }) => memberId));
    const closed =
      poll.closedAt !== null || (poll.closesAt !== null && poll.closesAt <= observedAt);
    const lines = poll.options.map((option) => {
      const votes = poll.votes.filter(({ optionId }) => optionId === option.id);
      const names = votes.map(
        ({ member }) => `${userDisplayName(member.user)} (member ${member.id})`,
      );
      const percent =
        respondents.length === 0 ? 0 : Math.round((votes.length / respondents.length) * 100);

      return `- ${option.label}: ${votes.length} votes (${percent}% of respondents)${names.length ? `: ${names.join(", ")}` : ""}`;
    });

    return [
      {
        pollId: poll.id,
        messageId: poll.commentId ?? poll.postId,
        text: [
          `[Poll results observed ${observedAt.toISOString()}; poll ${poll.id}]`,
          `Question: ${poll.question}`,
          `Status: ${closed ? "closed" : "open"}; ${poll.allowMultiple ? "multiple answers allowed" : "single choice"}; ${respondents.length} respondents${poll.closesAt ? `; deadline ${poll.closesAt.toISOString()}` : ""}`,
          ...lines,
        ].join("\n"),
      },
    ];
  });
});

export const appendPollResults = (
  content: string,
  results: ReadonlyArray<{ readonly text: string }>,
) => [content, ...results.map(({ text }) => text)].filter(Boolean).join("\n\n");
