import type { PollView } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { AgentMessageInput } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { getMatchingNodes, PollAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { Array, Clock, Effect, HashMap, Option, pipe, Schema } from "effect";

const POLL_SELECT = {
  id: true,
  question: true,
  closesAt: true,
  closedAt: true,
  options: { orderBy: { position: "asc" }, select: { id: true, label: true } },
  votes: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      optionId: true,
      member: { select: { user: { select: { firstName: true, lastName: true, name: true } } } },
    },
  },
} satisfies Prisma.PollSelect;

interface PollRow {
  readonly id: string;
  readonly question: string;
  readonly closesAt: Date | null;
  readonly closedAt: Date | null;
  readonly options: ReadonlyArray<{ readonly id: string; readonly label: string }>;
  readonly votes: ReadonlyArray<{
    readonly optionId: string;
    readonly member: {
      readonly user: {
        readonly firstName: string | null;
        readonly lastName: string | null;
        readonly name: string | null;
      };
    };
  }>;
}

const pollView = (poll: PollRow, observedAt: number): PollView => ({
  question: poll.question,
  options: Array.map(poll.options, ({ id, label }) => {
    const votes = Array.filter(poll.votes, ({ optionId }) => optionId === id);

    return {
      label,
      votes: votes.length,
      voters: Array.map(votes, ({ member }) => userDisplayName(member.user)),
    };
  }),
  closesAt: Option.getOrUndefined(
    Option.map(Option.fromNullable(poll.closesAt), (at) => at.toISOString()),
  ),
  closed:
    poll.closedAt !== null || (poll.closesAt !== null && poll.closesAt.getTime() <= observedAt),
});

const pollIdsOf = (documents: ReadonlyArray<JSONContent>) =>
  pipe(
    Array.flatMap(documents, (document) => getMatchingNodes(document, "poll")),
    Array.filterMap(({ attrs }) => Schema.decodeUnknownOption(PollAttrsSchema)(attrs)),
    Array.map(({ id }) => id),
    Array.dedupe,
  );

interface LoadMessagePollsOptions {
  readonly rows: ReadonlyArray<AgentMessageInput>;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const loadMessagePolls = Effect.fn("ai.agentMessages.polls")(function* ({
  rows,
  documents,
}: LoadMessagePollsOptions) {
  const db = yield* PrismaService;

  const pollIds = pollIdsOf(documents);

  if (!Array.isNonEmptyReadonlyArray(pollIds)) return HashMap.empty<string, PollView>();

  const postIds = Array.dedupe(Array.filterMap(rows, ({ postId }) => Option.fromNullable(postId)));
  const observedAt = yield* Clock.currentTimeMillis;
  const polls = yield* db.poll.findMany({
    where: {
      id: { in: pollIds },
      OR: [{ postId: { in: postIds } }, { commentId: { in: Array.map(rows, ({ id }) => id) } }],
    },
    select: POLL_SELECT,
  });

  return HashMap.fromIterable(
    Array.map(polls, (poll) => [poll.id, pollView(poll, observedAt)] as const),
  );
});
