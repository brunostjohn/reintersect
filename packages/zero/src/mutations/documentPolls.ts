import type { JSONContent } from "@tiptap/core";
import { TransactionService } from "@reintersect/effect/clientServices";
import {
  getPolls,
  hasNode,
  type PollAttrs,
  PublishedPollAttrsSchema,
  pollDefinitionEqual,
  validateTiptapDocument,
} from "@reintersect/tiptap/isomorphic";
import { Clock, Effect, Option, Schema } from "effect";
import { builder } from "#builder";
import { InvalidArgumentException, NotAllowedException } from "#effect/errors";

interface SyncDocumentPollsOptions {
  content: JSONContent;
  postId: string;
  commentId?: string;
  memberId: string;
  confirmedRemovedPollIds?: readonly string[];
}

export const deletePollRecords = Effect.fn("poll.deleteRecords.client")(function* (pollId: string) {
  const tx = yield* TransactionService;

  const votes = yield* tx.run(builder.pollVote.where("pollId", "=", pollId));
  const options = yield* tx.run(builder.pollOption.where("pollId", "=", pollId));
  yield* Effect.forEach(votes, (vote) => tx.mutate.pollVote.delete({ id: vote.id }), {
    discard: true,
  });
  yield* Effect.forEach(options, (option) => tx.mutate.pollOption.delete({ id: option.id }), {
    discard: true,
  });
  yield* tx.mutate.poll.delete({ id: pollId });
});

const publishedDocument = (document: JSONContent, polls: readonly PollAttrs[]): JSONContent => {
  if (document.type === "quote") return document;
  if (document.type === "poll") {
    const attrs = polls.find((poll) => poll.id === document.attrs?.id);
    return { ...document, attrs: { ...attrs, published: true } };
  }

  return document.content
    ? { ...document, content: document.content.map((node) => publishedDocument(node, polls)) }
    : document;
};

interface SavePollDefinitionOptions {
  poll: PollAttrs;
  postId: string;
  commentId?: string;
  memberId: string;
  now: number;
}

const savePollDefinition = Effect.fn("poll.saveDefinition.client")(function* ({
  poll,
  postId,
  commentId,
  memberId,
  now,
}: SavePollDefinitionOptions) {
  const tx = yield* TransactionService;

  const existing = yield* tx
    .run(
      builder.poll
        .where("id", "=", poll.id)
        .related("options", (q) => q.orderBy("position", "asc"))
        .one(),
    )
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isSome(existing)) {
    const row = existing.value;
    if (
      row.postId !== postId ||
      row.commentId !== (commentId ?? null) ||
      row.createdByMemberId !== memberId
    ) {
      return yield* new NotAllowedException({
        message: "A poll cannot be moved to another document",
      });
    }

    if (pollDefinitionEqual(poll, { ...row, published: true })) return;
    if (row.firstVotedAt !== null) {
      return yield* new NotAllowedException({
        message: "Poll wording is locked after the first vote",
      });
    }

    yield* Effect.forEach(row.options, (option) => tx.mutate.pollOption.delete({ id: option.id }), {
      discard: true,
    });
    yield* tx.mutate.poll.update({
      id: poll.id,
      question: poll.question,
      allowMultiple: poll.allowMultiple,
      updatedAt: now,
    });
  } else {
    yield* Effect.fail(
      new NotAllowedException({ message: "Copy the poll to create a new one" }),
    ).pipe(Effect.when(() => poll.published));
    if (poll.closesAt !== null && poll.closesAt <= now) {
      return yield* new InvalidArgumentException({
        message: "The poll deadline must be in the future",
        argumentName: "closesAt",
      });
    }

    yield* tx.mutate.poll.insert({
      id: poll.id,
      postId,
      commentId: commentId ?? null,
      createdByMemberId: memberId,
      question: poll.question,
      allowMultiple: poll.allowMultiple,
      closesAt: poll.closesAt,
      closedAt: null,
      closedByMemberId: null,
      firstVotedAt: null,
      closureVersion: 0,
      notifiedClosureVersion: 0,
      createdAt: now,
      updatedAt: now,
    });
  }

  yield* Effect.forEach(
    poll.options,
    (option, position) =>
      tx.mutate.pollOption.insert({
        id: option.id,
        pollId: poll.id,
        label: option.label,
        position,
      }),
    { discard: true },
  );
});

export const rejectUnfiledPolls = (content: JSONContent) =>
  Effect.if(content.type === "poll" || hasNode(content, "poll"), {
    onTrue: () =>
      Effect.fail(
        new InvalidArgumentException({
          message: "A poll needs a conversation",
          argumentName: "content",
        }),
      ),
    onFalse: () => Effect.succeed(content),
  });

export const syncDocumentPolls = Effect.fn("poll.syncDocument.client")(function* ({
  content,
  postId,
  commentId,
  memberId,
  confirmedRemovedPollIds = [],
}: SyncDocumentPollsOptions) {
  const tx = yield* TransactionService;
  const now = yield* Clock.currentTimeMillis;

  yield* validateTiptapDocument({ type: commentId ? "comments" : "posts", document: content }).pipe(
    Effect.when(() => content.type === "poll" || hasNode(content, "poll")),
  );

  const extracted = yield* Effect.try({
    try: () => getPolls(content),
    catch: () =>
      new InvalidArgumentException({ message: "Invalid poll document", argumentName: "content" }),
  });
  const polls = yield* Schema.decodeUnknown(Schema.Array(PublishedPollAttrsSchema))(extracted).pipe(
    Effect.map((items) =>
      items.map((poll) => ({
        ...poll,
        question: poll.question.trim(),
        options: poll.options.map((option) => ({ ...option, label: option.label.trim() })),
      })),
    ),
  );
  const stored = yield* tx.run(
    builder.poll
      .where("postId", "=", postId)
      .where("commentId", commentId === undefined ? "IS" : "=", commentId ?? null)
      .related("options", (q) => q.orderBy("position", "asc")),
  );
  const removed = stored.filter((poll) => !polls.some(({ id }) => id === poll.id));
  if (
    removed.some((poll) => poll.firstVotedAt !== null && !confirmedRemovedPollIds.includes(poll.id))
  ) {
    return yield* new NotAllowedException({
      message: "Confirm removing polls that have received votes",
    });
  }

  yield* Effect.forEach(removed, (poll) => deletePollRecords(poll.id), { discard: true });
  yield* Effect.forEach(
    polls,
    (poll) => savePollDefinition({ poll, postId, commentId, memberId, now }),
    { discard: true },
  );

  return polls.length === 0 ? content : publishedDocument(content, polls);
});
