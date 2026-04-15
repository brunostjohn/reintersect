import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { GenericError, NotAllowedError, NotFoundError } from "@/errors/generic";

const hasAccessToMessage = Effect.fn("files.hasAccessToMessage")(function* ({ id, memberId }) {
  const db = yield* PrismaService;
  const message = yield* db.memberChatMessage
    .findFirst({
      where: {
        id: id,
        OR: [{ fromMemberId: memberId }, { toMemberId: memberId }],
      },
    })
    .pipe(Effect.mapError((e) => new GenericError({ message: e.message })));

  if (!message) {
    return yield* Effect.fail(
      new NotFoundError({ message: "Message not found, or you don't have access to it" }),
    );
  }

  return yield* Effect.succeed(true);
});

const hasAccessToPost = Effect.fn("files.hasAccessToPost")(function* ({ id, memberId }) {
  const db = yield* PrismaService;
  const post = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: id },
      include: { team: true },
    })
    .pipe(Effect.mapError((e) => new GenericError({ message: e.message })));

  if (!post) {
    return yield* Effect.fail(
      new NotFoundError({ message: "Post not found, or you don't have access to it" }),
    );
  }

  const teamMember = yield* db.teamMember
    .findFirst({
      where: {
        teamId: post.teamId,
        memberId: memberId,
        disabled: false,
      },
    })
    .pipe(Effect.mapError((e) => new GenericError({ message: e.message })));

  if (!teamMember) {
    return yield* Effect.fail(
      new NotAllowedError({ message: "You don't have access to this post" }),
    );
  }

  return yield* Effect.succeed(true);
});

const hasAccessToComment = Effect.fn("files.hasAccessToComment")(function* ({ id, memberId }) {
  const db = yield* PrismaService;
  const comment = yield* db.teamMessageBoardPostComment
    .findFirst({
      where: { id: id },
    })
    .pipe(Effect.mapError((e) => new GenericError({ message: e.message })));

  if (!comment) {
    return yield* Effect.fail(
      new NotFoundError({ message: "Comment not found, or you don't have access to it" }),
    );
  }
  return yield* hasAccessToPost({ id: comment.postId, memberId });
});

const accessCheckFunctions = {
  Message: hasAccessToMessage,
  Post: hasAccessToPost,
  Comment: hasAccessToComment,
};

export const hasAccessToFile = Effect.fn("files.hasAccessToFile")(function* ({ fileId, memberId }) {
  const db = yield* PrismaService;
  const file = yield* db.fileUpload
    .findUnique({
      where: { id: fileId },
    })
    .pipe(Effect.mapError((e) => new GenericError({ message: e.message })));
  if (!file) {
    return yield* Effect.fail(new NotFoundError({ message: "File not found" }));
  }

  yield* Effect.annotateCurrentSpan({ file });

  if (file.status !== "Uploaded") {
    return yield* Effect.fail(new NotFoundError({ message: "File not found" }));
  }

  if (file.uploadLocation === null || file.locationId === null) {
    // Users can access their own uploads prior to associating them with a location
    // this is to allow users to view thier own images, and download attached files prior to posting
    if (file.memberId === memberId) {
      return yield* Effect.succeed(true);
    }
    return yield* Effect.fail(new NotFoundError({ message: "File not found" }));
  }
  if (!(file.uploadLocation in accessCheckFunctions)) {
    return yield* Effect.fail(new NotFoundError({ message: "Invalid upload location" }));
  }

  return yield* accessCheckFunctions[file.uploadLocation]({ id: file.locationId, memberId });
});
