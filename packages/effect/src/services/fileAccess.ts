import {
  agentConversationAccessibleBy,
  type FileUpload,
  PrismaService,
} from "@reintersect/database";
import { Effect, Match } from "effect";
import { GenericError, NotAllowedError, NotFoundError } from "#errors/index";
import {
  hasAccessToIntegrationBlock,
  hasAccessToIntegrationBlockMirror,
} from "#services/apps/blocks/fileAccess";

export type FileLocationAccessPolicy =
  | { readonly kind: "live" }
  | { readonly kind: "member"; readonly memberId: string }
  | { readonly kind: "circles"; readonly circleIds: ReadonlyArray<string> };

export interface FileLocationAccessOptions {
  readonly file: Pick<FileUpload, "id" | "locationId" | "memberId" | "uploadLocation">;
  readonly policy: FileLocationAccessPolicy;
}

export interface HasAccessToFileOptions {
  readonly fileId: string;
  readonly memberId: string;
}

interface LocationAccessOptions {
  readonly id: string;
  readonly policy: FileLocationAccessPolicy;
}

const hasAccessToMessage = Effect.fn("files.hasAccessToMessage")(function* ({
  id,
  policy,
}: LocationAccessOptions) {
  const db = yield* PrismaService;

  if (policy.kind === "circles") {
    return yield* new NotFoundError({
      message: "Message not found, or you don't have access to it",
    });
  }

  const message = yield* Match.value(policy).pipe(
    Match.when({ kind: "live" }, () => db.memberChatMessage.findFirst({ where: { id } })),
    Match.when({ kind: "member" }, ({ memberId }) =>
      db.memberChatMessage.findFirst({
        where: {
          id,
          OR: [{ fromMemberId: memberId }, { toMemberId: memberId }],
        },
      }),
    ),
    Match.exhaustive,
    Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
    Effect.mapError(() => new GenericError({ message: "Internal server error" })),
  );

  yield* Effect.fromNullable(message).pipe(
    Effect.mapError(
      () => new NotFoundError({ message: "Message not found, or you don't have access to it" }),
    ),
  );

  return true;
});

interface CircleAccessOptions {
  readonly teamId: string;
  readonly policy: FileLocationAccessPolicy;
  readonly notFound: NotFoundError;
}

const hasAccessToCircle = Effect.fn("files.hasAccessToCircle")(function* ({
  teamId,
  policy,
  notFound,
}: CircleAccessOptions) {
  const db = yield* PrismaService;

  if (policy.kind === "live") return true;
  if (policy.kind === "circles") {
    return yield* Effect.if(policy.circleIds.includes(teamId), {
      onTrue: () => Effect.succeed(true),
      onFalse: () => notFound,
    });
  }

  yield* db.teamMember
    .findFirst({
      where: {
        teamId,
        memberId: policy.memberId,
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

const hasAccessToPost = Effect.fn("files.hasAccessToPost")(function* ({
  id,
  policy,
}: LocationAccessOptions) {
  const db = yield* PrismaService;

  const notFound = new NotFoundError({ message: "Post not found, or you don't have access to it" });
  const post = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id },
      select: { teamId: true },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(notFound)),
    );

  return yield* hasAccessToCircle({ teamId: post.teamId, policy, notFound });
});

const hasAccessToComment = Effect.fn("files.hasAccessToComment")(function* ({
  id,
  policy,
}: LocationAccessOptions) {
  const db = yield* PrismaService;

  const notFound = new NotFoundError({
    message: "Comment not found, or you don't have access to it",
  });
  const comment = yield* db.teamMessageBoardPostComment
    .findFirst({
      where: { id },
      select: { postId: true, teamId: true },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(notFound)),
    );

  if (policy.kind === "live") return true;
  if (comment.postId !== null) return yield* hasAccessToPost({ id: comment.postId, policy });
  if (comment.teamId === null) return yield* notFound;

  return yield* hasAccessToCircle({ teamId: comment.teamId, policy, notFound });
});

const hasAccessToPostDraft = Effect.fn("files.hasAccessToPostDraft")(function* ({
  id,
  policy,
}: LocationAccessOptions) {
  if (policy.kind !== "member") {
    return yield* new NotFoundError({ message: "File not found" });
  }

  const db = yield* PrismaService;

  yield* db.postDraft
    .findFirst({
      where: { id, memberId: policy.memberId },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.filterOrFail(
        (draft) => !!draft,
        () => new NotFoundError({ message: "File not found, or you don't have access to it" }),
      ),
    );

  return true;
});

const hasAccessToChatArchiveMessage = Effect.fn("files.hasAccessToChatArchiveMessage")(function* ({
  id,
  policy,
}: LocationAccessOptions) {
  const db = yield* PrismaService;

  const message = yield* Match.value(policy).pipe(
    Match.when({ kind: "live" }, () =>
      db.chatArchiveMessage.findFirst({ where: { id }, select: { id: true } }),
    ),
    Match.when({ kind: "member" }, ({ memberId }) =>
      db.chatArchiveMessage.findFirst({
        where: { id, team: { teamMembers: { some: { memberId, disabled: false } } } },
        select: { id: true },
      }),
    ),
    Match.when({ kind: "circles" }, ({ circleIds }) =>
      db.chatArchiveMessage.findFirst({
        where: { id, teamId: { in: [...circleIds] } },
        select: { id: true },
      }),
    ),
    Match.exhaustive,
    Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
    Effect.mapError(() => new GenericError({ message: "Internal server error" })),
  );

  yield* Effect.fromNullable(message).pipe(
    Effect.mapError(
      () =>
        new NotFoundError({
          message: "Archived message not found, or you don't have access to it",
        }),
    ),
  );

  return true;
});

const hasAccessToAgentAttachment = Effect.fn("files.hasAccessToAgentAttachment")(function* ({
  fileId,
  memberId,
}: HasAccessToFileOptions) {
  const db = yield* PrismaService;

  const member = yield* db.member
    .findUnique({
      where: { id: memberId },
      select: { organizationId: true, userId: true },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.flatMap(Effect.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new NotFoundError({ message: "File not found" })),
      ),
    );
  const conversation = agentConversationAccessibleBy({
    memberId,
    orgId: member.organizationId,
    userId: member.userId,
  });

  yield* db.memberAgentConversationAttachment
    .findFirst({
      where: {
        fileUploadId: fileId,
        OR: [{ userMessage: { conversation } }, { assistantMessage: { conversation } }],
      },
      select: { id: true },
    })
    .pipe(
      Effect.tapError(() => Effect.annotateCurrentSpan({ "db.error": true })),
      Effect.mapError(() => new GenericError({ message: "Internal server error" })),
      Effect.filterOrFail(
        (attachment) => !!attachment,
        () => new NotFoundError({ message: "File not found" }),
      ),
    );

  return true;
});

export const assertFileLocationAccess = Effect.fn("files.assertFileLocationAccess")(function* ({
  file,
  policy,
}: FileLocationAccessOptions) {
  const { locationId, uploadLocation } = file;

  if (uploadLocation === null) {
    if (policy.kind !== "member") return yield* new NotFoundError({ message: "File not found" });
    if (file.memberId === policy.memberId) return true;

    return yield* hasAccessToAgentAttachment({ fileId: file.id, memberId: policy.memberId });
  }
  if (locationId === null) {
    return yield* new NotFoundError({ message: "File not found" });
  }

  return yield* Match.value(uploadLocation).pipe(
    Match.when("Message", () => hasAccessToMessage({ id: locationId, policy })),
    Match.when("Post", () => hasAccessToPost({ id: locationId, policy })),
    Match.when("PostDraft", () => hasAccessToPostDraft({ id: locationId, policy })),
    Match.when("Comment", () => hasAccessToComment({ id: locationId, policy })),
    Match.when("ChatArchive", () => hasAccessToChatArchiveMessage({ id: locationId, policy })),
    Match.when("IntegrationBlock", () =>
      hasAccessToIntegrationBlock({ id: locationId, fileId: file.id, policy }),
    ),
    Match.when("IntegrationBlockMirror", () =>
      hasAccessToIntegrationBlockMirror({ id: locationId, policy }),
    ),
    Match.exhaustive,
  );
});

export const hasAccessToFile = Effect.fn("files.hasAccessToFile")(function* ({
  fileId,
  memberId,
}: HasAccessToFileOptions) {
  const db = yield* PrismaService;

  const file = yield* db.fileUpload
    .findUnique({
      where: { id: fileId, status: "Uploaded" },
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

  return yield* assertFileLocationAccess({ file, policy: { kind: "member", memberId } });
});
