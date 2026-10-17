import { PrismaService } from "@reintersect/database/effect";
import { textDocument } from "@reintersect/database/loadtestContent";
import { ensurePostCounts } from "@reintersect/database/turnState";
import { Clock, Effect } from "effect";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "./ids";
import {
  POLL_PLAYGROUND_SLUG,
  POLL_PLAYGROUND_TEAM_ID,
  pollFixtures,
  pollPlaygroundId,
} from "./pollFixtures";

export const seedPollPlayground = Effect.gen(function* () {
  const db = yield* PrismaService;
  const now = yield* Clock.currentTimeMillis;

  const fixtures = pollFixtures(now);
  const memberIds = [BRUNO_MEMBER_ID, BRUNO_RE_MEMBER_ID, FABIA_MEMBER_ID, AUSTIN_MEMBER_ID];
  yield* db.member
    .findMany({ where: { id: { in: memberIds }, organizationId: REINTERSECT_ORG_ID } })
    .pipe(
      Effect.filterOrDieMessage(
        (members) => members.length === memberIds.length,
        "The normal local seed members must exist before seeding polls",
      ),
    );
  yield* db.team.upsert({
    where: { id: POLL_PLAYGROUND_TEAM_ID },
    update: {},
    create: {
      id: POLL_PLAYGROUND_TEAM_ID,
      name: "Poll playground",
      emoji: "📊",
      slug: POLL_PLAYGROUND_SLUG,
      description:
        "Interactive poll examples for keyboard, voting, deadlines, editing, and replies.",
      orgId: REINTERSECT_ORG_ID,
      visibility: "private",
      createdAt: new Date(now),
      head: { create: { createdAt: new Date(now) } },
    },
  });
  yield* Effect.forEach(
    memberIds,
    (memberId, index) =>
      db.teamMember.upsert({
        where: { teamId_memberId: { teamId: POLL_PLAYGROUND_TEAM_ID, memberId } },
        update: {},
        create: {
          id: pollPlaygroundId("member", String(index)),
          teamId: POLL_PLAYGROUND_TEAM_ID,
          memberId,
          role: memberId === BRUNO_MEMBER_ID ? "owner" : "member",
        },
      }),
    { discard: true },
  );

  const pollData = (poll: (typeof fixtures.posts)[number]["polls"][number], authorId: string) => ({
    id: poll.attrs.id,
    createdByMemberId: authorId,
    question: poll.attrs.question,
    allowMultiple: poll.attrs.allowMultiple,
    closesAt: poll.attrs.closesAt === null ? null : new Date(poll.attrs.closesAt),
    closedAt: poll.closedAt,
    closedByMemberId: poll.manuallyClosed ? authorId : null,
    firstVotedAt: poll.firstVotedAt,
    closureVersion: poll.closureVersion,
    notifiedClosureVersion: poll.closureVersion,
    options: { create: poll.attrs.options.map((option, position) => ({ ...option, position })) },
    votes: {
      create: poll.votes.map((vote) => ({
        ...vote,
        id: `${poll.attrs.id}:${vote.memberId}:${vote.optionId}`,
      })),
    },
  });
  yield* Effect.forEach(
    fixtures.posts,
    (post, index) =>
      db.teamMessageBoardPost.upsert({
        where: { id: pollPlaygroundId("post", post.key) },
        update: {},
        create: {
          id: pollPlaygroundId("post", post.key),
          teamId: POLL_PLAYGROUND_TEAM_ID,
          authorId: post.authorId,
          title: textDocument(post.title),
          seeded: true,
          createdAt: new Date(now - index * 60_000),
          content: {
            type: "doc",
            content: [
              ...textDocument(post.instructions).content,
              ...post.polls.map((poll) => ({ type: "poll", attrs: poll.attrs })),
            ],
          },
          polls: { create: post.polls.map((poll) => pollData(poll, post.authorId)) },
        },
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    fixtures.replies,
    (reply, index) =>
      db.teamMessageBoardPostComment.upsert({
        where: { id: pollPlaygroundId("reply", reply.key) },
        update: {},
        create: {
          id: pollPlaygroundId("reply", reply.key),
          postId: pollPlaygroundId("post", "01"),
          teamId: POLL_PLAYGROUND_TEAM_ID,
          authorId: BRUNO_MEMBER_ID,
          createdAt: new Date(now + index),
          repliesToId: index === 0 ? null : pollPlaygroundId("reply", "13"),
          content: {
            type: "doc",
            content: [
              ...textDocument(reply.instructions).content,
              { type: "poll", attrs: reply.poll.attrs },
            ],
          },
          polls: {
            create: {
              ...pollData(reply.poll, BRUNO_MEMBER_ID),
              postId: pollPlaygroundId("post", "01"),
            },
          },
        },
      }),
    { discard: true },
  );
  yield* Effect.forEach(
    fixtures.drafts,
    (draft) =>
      db.postDraft.upsert({
        where: { id: pollPlaygroundId("draft", draft.key) },
        update: {},
        create: {
          id: pollPlaygroundId("draft", draft.key),
          memberId: BRUNO_MEMBER_ID,
          teamId: POLL_PLAYGROUND_TEAM_ID,
          title: textDocument(draft.title),
          content: { type: "doc", content: [{ type: "poll", attrs: draft.poll }] },
        },
      }),
    { discard: true },
  );

  const commentCount = yield* db.teamMessageBoardPostComment.count({
    where: { postId: pollPlaygroundId("post", "01") },
  });
  yield* ensurePostCounts(pollPlaygroundId("post", "01"));
  yield* db.teamMessageBoardPostCounts.updateMany({
    where: { id: pollPlaygroundId("post", "01"), commentCount: { not: commentCount } },
    data: { commentCount },
  });

  return {
    teamId: POLL_PLAYGROUND_TEAM_ID,
    slug: POLL_PLAYGROUND_SLUG,
    posts: fixtures.posts.map(({ key, title }) => ({ id: pollPlaygroundId("post", key), title })),
    draftIds: fixtures.drafts.map(({ key }) => pollPlaygroundId("draft", key)),
  };
});
