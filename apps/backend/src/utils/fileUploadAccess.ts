import { PrismaService } from "@reintersect/database";
import { GenericError, NotAllowedError, NotFoundError } from "@reintersect/effect/errors";
import { Effect } from "effect";

const hasAccessToMessage = Effect.fn("files.hasAccessToMessage")(function* ({
  id,
  memberId,
}: {
  id: string;
  memberId: string;
}) {
  const db = yield* PrismaService;
  yield* db.memberChatMessage
    .findFirst({
      where: {
        id: id,
        OR: [{ fromMemberId: memberId }, { toMemberId: memberId }],
      },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.filterOrFail(
        (message) => !!message,
        () => new NotFoundError({ message: "Message not found, or you don't have access to it" }),
      ),
    );

  return true;
});

const hasAccessToPost = Effect.fn("files.hasAccessToPost")(function* ({
  id,
  memberId,
}: {
  id: string;
  memberId: string;
}) {
  const db = yield* PrismaService;
  const post = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: id },
      include: { team: true },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.filterOrFail(
        (p) => !!p,
        () => new NotFoundError({ message: "Post not found, or you don't have access to it" }),
      ),
    );

  yield* db.teamMember
    .findFirst({
      where: {
        teamId: post.teamId,
        memberId: memberId,
        disabled: false,
      },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.filterOrFail(
        (teamMember) => !!teamMember,
        () => new NotAllowedError({ message: "You don't have access to this post" }),
      ),
    );

  return true;
});

const hasAccessToComment = Effect.fn("files.hasAccessToComment")(function* ({
  id,
  memberId,
}: {
  id: string;
  memberId: string;
}) {
  const db = yield* PrismaService;
  const comment = yield* db.teamMessageBoardPostComment
    .findFirst({
      where: { id: id },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.filterOrFail(
        (c) => !!c,
        () => new NotFoundError({ message: "Comment not found, or you don't have access to it" }),
      ),
    );

  return yield* hasAccessToPost({ id: comment.postId, memberId });
});

const accessCheckFunctions = {
  Message: hasAccessToMessage,
  Post: hasAccessToPost,
  Comment: hasAccessToComment,
};

export const hasAccessToFile = Effect.fn("files.hasAccessToFile")(function* ({
  fileId,
  memberId,
}: {
  fileId: string;
  memberId: string;
}) {
  const db = yield* PrismaService;
  const file = yield* db.fileUpload
    .findUnique({
      where: { id: fileId },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.filterOrFail(
        (f) => !!f,
        () => new NotFoundError({ message: "File not found, or you don't have access to it" }),
      ),
    );

  yield* Effect.annotateCurrentSpan({
    "file.id": file.id,
    "file.status": file.status,
    "file.upload_location": file.uploadLocation ?? "unassociated",
  });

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
    yield* Effect.annotateCurrentSpan({ error_cause: "Invalid upload location" });
    return yield* Effect.fail(new GenericError({ message: "Internal server error" }));
  }

  return yield* accessCheckFunctions[file.uploadLocation]({ id: file.locationId, memberId });
});
