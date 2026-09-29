import type { PollAttrs } from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import {
  clonePoll,
  documentNode,
  getPolls,
  makePollNode,
  textDocument,
} from "@reintersect/tiptap/isomorphic";
import { Effect, Equal, Exit } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runZQL,
} from "#__test__/index";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";
import { commentClientMutators, postClientMutators } from "#mutations/index";
import { pollClientMutators } from "#mutations/poll";
import { pollQueries } from "#queries/polls";

const CREATED_AT = 1_800_000_000_000;
const FUTURE_DEADLINE = 4_000_000_000_000;
const title = textDocument("Shipping poll");

const makePoll = (overrides: Partial<PollAttrs> = {}): PollAttrs => ({
  id: createId(),
  question: "When should we ship?",
  options: [
    { id: createId(), label: "Monday" },
    { id: createId(), label: "Tuesday" },
    { id: createId(), label: "Wednesday" },
  ],
  allowMultiple: false,
  closesAt: null,
  published: false,
  ...overrides,
});

interface CreatePollPostOptions {
  poll?: PollAttrs;
  teamSlug?: string;
}

const createPollPost = Effect.fn("test.createPollPost")(function* ({
  poll = makePoll(),
  teamSlug = "all-hands",
}: CreatePollPostOptions = {}) {
  const postId = createId();

  yield* runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug,
      title,
      content: documentNode([makePollNode(poll)]),
      createdAt: CREATED_AT,
      eventId: createUlid(CREATED_AT),
    },
    ctx: BRUNO_CTX,
  });

  return { postId, poll };
});

interface CreatePollReplyOptions {
  postId: string;
  repliesToId?: string;
}

const createPollReply = Effect.fn("test.createPollReply")(function* ({
  postId,
  repliesToId,
}: CreatePollReplyOptions) {
  const replyId = createId();
  const poll = makePoll();

  yield* runMutator(commentClientMutators.create, {
    args: {
      id: replyId,
      postId,
      repliesToId,
      content: documentNode([makePollNode(poll)]),
      createdAt: CREATED_AT,
      eventId: createUlid(CREATED_AT),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
    },
    ctx: BRUNO_CTX,
  });

  return { replyId, poll };
});

describe("poll persistence and responses", () => {
  it.effect("publishes polls atomically in posts, replies, and nested replies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, poll } = yield* createPollPost({
        poll: makePoll({ question: "  When should we ship?  " }),
      });
      const reply = yield* createPollReply({ postId });
      const nested = yield* createPollReply({ postId, repliesToId: reply.replyId });
      const stored = yield* db.poll.findMany({ where: { postId }, include: { options: true } });
      const post = yield* db.teamMessageBoardPost.findUniqueOrThrow({ where: { id: postId } });

      expect(stored).toHaveLength(3);
      expect(stored.find(({ id }) => id === poll.id)).toMatchObject({
        postId,
        commentId: null,
        createdByMemberId: BRUNO_MEMBER_ID,
        question: "When should we ship?",
        firstVotedAt: null,
        options: expect.arrayContaining(
          poll.options.map((option) => expect.objectContaining(option)),
        ),
      });
      expect(stored.find(({ id }) => id === reply.poll.id)?.commentId).toBe(reply.replyId);
      expect(stored.find(({ id }) => id === nested.poll.id)?.commentId).toBe(nested.replyId);
      expect(getPolls(post.content)).toEqual([
        { ...poll, question: poll.question.trim(), published: true },
      ]);

      const postPolls = yield* runZQL(
        pollQueries.byDocument.fn({ args: { postId }, ctx: AUSTIN_CTX }),
      );
      const replyPolls = yield* runZQL(
        pollQueries.byDocument.fn({
          args: { postId, commentId: reply.replyId },
          ctx: AUSTIN_CTX,
        }),
      );

      expect(postPolls.map(({ id }) => id)).toEqual([poll.id]);
      expect(replyPolls.map(({ id }) => id)).toEqual([reply.poll.id]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "replaces one member's single choice and keeps wording locked while any vote remains",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId, poll } = yield* createPollPost();
        const [first, second] = poll.options;
        yield* runMutator(pollClientMutators.setResponse, {
          args: { pollId: poll.id, optionIds: [first.id] },
          ctx: AUSTIN_CTX,
        });
        const firstVote = yield* db.poll.findUniqueOrThrow({ where: { id: poll.id } });
        yield* runMutator(pollClientMutators.setResponse, {
          args: { pollId: poll.id, optionIds: [second.id] },
          ctx: AUSTIN_CTX,
        });
        yield* runMutator(pollClientMutators.setResponse, {
          args: { pollId: poll.id, optionIds: [second.id] },
          ctx: AUSTIN_CTX,
        });

        expect(yield* db.pollVote.findMany({ where: { pollId: poll.id } })).toMatchObject([
          { memberId: AUSTIN_MEMBER_ID, optionId: second.id },
        ]);

        yield* runMutator(pollClientMutators.setResponse, {
          args: { pollId: poll.id, optionIds: [first.id] },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(pollClientMutators.setResponse, {
          args: { pollId: poll.id, optionIds: [] },
          ctx: AUSTIN_CTX,
        });
        const locked = yield* runMutator(postClientMutators.edit, {
          args: {
            id: postId,
            title,
            content: documentNode([makePollNode({ ...poll, question: "Different?" })]),
          },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const after = yield* db.poll.findUniqueOrThrow({ where: { id: poll.id } });

        expect(
          Equal.equals(
            locked,
            Exit.fail(
              new NotAllowedException({
                message: "Poll wording is locked after the first vote",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* db.pollVote.findMany({ where: { pollId: poll.id } })).toMatchObject([
          { memberId: BRUNO_MEMBER_ID, optionId: first.id },
        ]);
        expect(firstVote.firstVotedAt).toBeInstanceOf(Date);
        expect(after.firstVotedAt).toEqual(firstVote.firstVotedAt);
        expect(after.question).toBe(poll.question);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("unlocks wording once every vote is withdrawn and locks it again on a new vote", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, poll } = yield* createPollPost();
      const selection = { pollId: poll.id, optionIds: [poll.options[0].id] };
      const withdrawal = { pollId: poll.id, optionIds: [] };
      yield* runMutator(pollClientMutators.setResponse, { args: selection, ctx: AUSTIN_CTX });
      yield* runMutator(pollClientMutators.setResponse, { args: selection, ctx: BRUNO_CTX });
      yield* runMutator(pollClientMutators.setResponse, { args: withdrawal, ctx: AUSTIN_CTX });
      yield* runMutator(pollClientMutators.setResponse, { args: withdrawal, ctx: BRUNO_CTX });
      const withdrawn = yield* db.poll.findUniqueOrThrow({ where: { id: poll.id } });

      expect(yield* db.pollVote.count({ where: { pollId: poll.id } })).toBe(0);
      expect(withdrawn.firstVotedAt).toBeNull();

      const reworded = { ...poll, question: "Which day works best?" };
      yield* runMutator(postClientMutators.edit, {
        args: { id: postId, title, content: documentNode([makePollNode(reworded)]) },
        ctx: BRUNO_CTX,
      });
      yield* runMutator(pollClientMutators.setResponse, { args: selection, ctx: AUSTIN_CTX });
      const locked = yield* runMutator(postClientMutators.edit, {
        args: {
          id: postId,
          title,
          content: documentNode([makePollNode({ ...reworded, question: "Different?" })]),
        },
        ctx: BRUNO_CTX,
      }).pipe(Effect.exit);
      const relocked = yield* db.poll.findUniqueOrThrow({ where: { id: poll.id } });

      expect(
        Equal.equals(
          locked,
          Exit.fail(
            new NotAllowedException({
              message: "Poll wording is locked after the first vote",
            }),
          ),
        ),
      ).toBe(true);
      expect(relocked.question).toBe(reworded.question);
      expect(relocked.firstVotedAt).toBeInstanceOf(Date);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("supports multi-choice replacement while rejecting invalid selections atomically", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { poll } = yield* createPollPost({ poll: makePoll({ allowMultiple: true }) });
      const single = yield* createPollPost();
      const [first, second] = poll.options;
      yield* runMutator(pollClientMutators.setResponse, {
        args: { pollId: poll.id, optionIds: [first.id, second.id] },
        ctx: AUSTIN_CTX,
      });
      yield* runMutator(pollClientMutators.setResponse, {
        args: { pollId: poll.id, optionIds: [first.id] },
        ctx: BRUNO_CTX,
      });
      yield* runMutator(pollClientMutators.setResponse, {
        args: { pollId: poll.id, optionIds: [second.id] },
        ctx: AUSTIN_CTX,
      });

      const invalid = yield* Effect.forEach(
        [
          { pollId: poll.id, optionIds: [first.id, first.id] },
          { pollId: poll.id, optionIds: [single.poll.options[0].id] },
          { pollId: single.poll.id, optionIds: single.poll.options.map(({ id }) => id) },
        ],
        (args) =>
          runMutator(pollClientMutators.setResponse, { args, ctx: AUSTIN_CTX }).pipe(Effect.exit),
      );

      expect(
        invalid.every((result) =>
          Equal.equals(
            result,
            Exit.fail(
              new InvalidArgumentException({
                message: "Select valid options from this poll",
                argumentName: "optionIds",
              }),
            ),
          ),
        ),
      ).toBe(true);
      expect(
        yield* db.pollVote.findMany({ where: { pollId: poll.id }, orderBy: { memberId: "asc" } }),
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ memberId: AUSTIN_MEMBER_ID, optionId: second.id }),
          expect.objectContaining({ memberId: BRUNO_MEMBER_ID, optionId: first.id }),
        ]),
      );
      expect(yield* db.pollVote.count({ where: { pollId: poll.id } })).toBe(2);
      expect(yield* db.pollVote.count({ where: { pollId: single.poll.id } })).toBe(0);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "keeps deadline changes authoritative and preserves responses across closure and reopening",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId, poll } = yield* createPollPost();
        const selection = { pollId: poll.id, optionIds: [poll.options[0].id] };
        yield* runMutator(pollClientMutators.setDeadline, {
          args: { pollId: poll.id, closesAt: FUTURE_DEADLINE },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(postClientMutators.edit, {
          args: { id: postId, title, content: documentNode([makePollNode(poll)]) },
          ctx: BRUNO_CTX,
        });
        expect((yield* db.poll.findUniqueOrThrow({ where: { id: poll.id } })).closesAt).toEqual(
          new Date(FUTURE_DEADLINE),
        );

        yield* runMutator(pollClientMutators.setResponse, { args: selection, ctx: AUSTIN_CTX });
        yield* db.poll.update({ where: { id: poll.id }, data: { closesAt: new Date(1) } });
        const expired = yield* runMutator(pollClientMutators.setResponse, {
          args: selection,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(
          Equal.equals(
            expired,
            Exit.fail(new NotAllowedException({ message: "This poll is closed" })),
          ),
        ).toBe(true);
        const invalidReopen = yield* runMutator(pollClientMutators.reopen, {
          args: { pollId: poll.id, closesAt: 1 },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(
          Equal.equals(
            invalidReopen,
            Exit.fail(
              new InvalidArgumentException({
                message: "The poll deadline must be in the future",
                argumentName: "closesAt",
              }),
            ),
          ),
        ).toBe(true);

        yield* runMutator(pollClientMutators.reopen, {
          args: { pollId: poll.id, closesAt: null },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(pollClientMutators.close, { args: { pollId: poll.id }, ctx: BRUNO_CTX });
        yield* runMutator(pollClientMutators.close, { args: { pollId: poll.id }, ctx: BRUNO_CTX });
        const closed = yield* db.poll.findUniqueOrThrow({ where: { id: poll.id } });
        expect(closed.closureVersion).toBe(1);
        expect(closed.closedAt).toBeInstanceOf(Date);
        const denied = yield* runMutator(pollClientMutators.setResponse, {
          args: selection,
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        expect(
          Equal.equals(
            denied,
            Exit.fail(new NotAllowedException({ message: "This poll is closed" })),
          ),
        ).toBe(true);

        yield* runMutator(pollClientMutators.reopen, {
          args: { pollId: poll.id, closesAt: FUTURE_DEADLINE },
          ctx: BRUNO_CTX,
        });
        const reopened = yield* db.poll.findUniqueOrThrow({
          where: { id: poll.id },
          include: { votes: true },
        });
        expect(reopened.closedAt).toBeNull();
        expect(reopened.firstVotedAt).toEqual(closed.firstVotedAt);
        expect(reopened.votes).toHaveLength(1);
        expect(reopened.votes[0].memberId).toBe(AUSTIN_MEMBER_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "restricts management to the author and hides private-circle polls from outsiders",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { poll } = yield* createPollPost({ teamSlug: "frens" });
        const unauthorized = yield* runMutator(pollClientMutators.close, {
          args: { pollId: poll.id },
          ctx: AUSTIN_CTX,
        }).pipe(Effect.exit);
        expect(
          Equal.equals(
            unauthorized,
            Exit.fail(
              new NotAllowedException({
                message: "Only the poll author can manage this poll",
              }),
            ),
          ),
        ).toBe(true);

        const outsider = yield* runMutator(pollClientMutators.setResponse, {
          args: { pollId: poll.id, optionIds: [poll.options[0].id] },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        expect(Equal.equals(outsider, Exit.fail(new NoSuchElementException()))).toBe(true);
        expect(
          yield* runZQL(pollQueries.byId.fn({ args: { pollId: poll.id }, ctx: FABIA_CTX })),
        ).toBeUndefined();
        expect(
          yield* runZQL(
            pollQueries.byId.fn({
              args: { pollId: poll.id },
              ctx: { ...BRUNO_CTX, userId: FABIA_CTX.userId },
            }),
          ),
        ).toBeUndefined();
        expect(yield* db.pollVote.count({ where: { pollId: poll.id } })).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "rejects copied live identities and publishes a clean clone with fresh identities",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const source = yield* createPollPost({ poll: makePoll({ closesAt: FUTURE_DEADLINE }) });
        yield* runMutator(pollClientMutators.setResponse, {
          args: { pollId: source.poll.id, optionIds: [source.poll.options[0].id] },
          ctx: AUSTIN_CTX,
        });
        const before = yield* db.teamMessageBoardPost.count({});
        const copied = yield* createPollPost({ poll: { ...source.poll, published: true } }).pipe(
          Effect.exit,
        );
        expect(
          Equal.equals(
            copied,
            Exit.fail(
              new NotAllowedException({
                message: "A poll cannot be moved to another document",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* db.teamMessageBoardPost.count({})).toBe(before);

        const cloned = yield* createPollPost({
          poll: clonePoll({ ...source.poll, published: true }, createId),
        });
        const stored = yield* db.poll.findUniqueOrThrow({
          where: { id: cloned.poll.id },
          include: { votes: true },
        });
        expect(stored.closesAt).toBeNull();
        expect(stored.firstVotedAt).toBeNull();
        expect(stored.votes).toHaveLength(0);
        expect(yield* db.pollVote.count({ where: { pollId: source.poll.id } })).toBe(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("requires explicit voted-poll removal and cleans its options and responses", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { postId, poll } = yield* createPollPost();
      const reply = yield* createPollReply({ postId });
      yield* runMutator(pollClientMutators.setResponse, {
        args: { pollId: poll.id, optionIds: [poll.options[0].id] },
        ctx: AUSTIN_CTX,
      });
      const content = textDocument("We have a result.");
      const rejected = yield* runMutator(postClientMutators.edit, {
        args: { id: postId, title, content },
        ctx: BRUNO_CTX,
      }).pipe(Effect.exit);
      expect(
        Equal.equals(
          rejected,
          Exit.fail(
            new NotAllowedException({
              message: "Confirm removing polls that have received votes",
            }),
          ),
        ),
      ).toBe(true);
      expect(yield* db.pollVote.count({ where: { pollId: poll.id } })).toBe(1);

      yield* runMutator(postClientMutators.edit, {
        args: { id: postId, title, content, confirmedRemovedPollIds: [poll.id] },
        ctx: BRUNO_CTX,
      });
      expect(yield* db.poll.count({ where: { id: poll.id } })).toBe(0);
      expect(yield* db.pollOption.count({ where: { pollId: poll.id } })).toBe(0);
      expect(yield* db.pollVote.count({ where: { pollId: poll.id } })).toBe(0);
      expect(yield* db.poll.count({ where: { id: reply.poll.id } })).toBe(1);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect(
    "cleans nested reply polls when deleting their parent and remaining polls with the post",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { postId, poll } = yield* createPollPost();
        const reply = yield* createPollReply({ postId });
        const nested = yield* createPollReply({ postId, repliesToId: reply.replyId });
        yield* runMutator(pollClientMutators.setResponse, {
          args: { pollId: nested.poll.id, optionIds: [nested.poll.options[0].id] },
          ctx: AUSTIN_CTX,
        });
        yield* runMutator(commentClientMutators.delete, {
          args: { id: reply.replyId },
          ctx: BRUNO_CTX,
        });

        expect(yield* db.poll.findMany({ where: { postId } })).toMatchObject([{ id: poll.id }]);
        expect(
          yield* db.pollOption.count({
            where: { pollId: { in: [reply.poll.id, nested.poll.id] } },
          }),
        ).toBe(0);
        expect(yield* db.pollVote.count({ where: { pollId: nested.poll.id } })).toBe(0);

        yield* runMutator(postClientMutators.delete, {
          args: { postId, teamSlug: "all-hands" },
          ctx: BRUNO_CTX,
        });
        expect(yield* db.poll.count({ where: { postId } })).toBe(0);
        expect(yield* db.pollOption.count({ where: { pollId: poll.id } })).toBe(0);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
