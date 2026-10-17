import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { NotAllowedError, NotFoundError } from "@reintersect/effect/errors";
import { assertFileLocationAccess, hasAccessToFile } from "@reintersect/effect/services";
import { createAllDbsLayer, testPostId, validParagraphContent } from "@reintersect/zero/test";
import { Cause, Effect, Exit, Option } from "effect";
import { createFileUpload } from "#__test__/fileUpload";

const failureOf = (exit: Exit.Exit<unknown, Error>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

describe("hasAccessToFile", () => {
  it.effect(
    "should allow owner to access own unassociated upload",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload();

        const result = yield* hasAccessToFile({
          fileId: file.id,
          memberId: BRUNO_MEMBER_ID,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(true));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should deny non-owner access to unassociated upload",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload();

        const error = yield* hasAccessToFile({
          fileId: file.id,
          memberId: FABIA_MEMBER_ID,
        }).pipe(Effect.exit);

        const failure = failureOf(error);
        expect(failure).toBeInstanceOf(NotFoundError);
        expect(failure?.message).toBe("File not found");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return NotFoundError for nonexistent file",
    Effect.fn(
      function* () {
        const error = yield* hasAccessToFile({
          fileId: "nonexistent-id",
          memberId: BRUNO_MEMBER_ID,
        }).pipe(Effect.exit);

        const failure = failureOf(error);
        expect(failure).toBeInstanceOf(NotFoundError);
        expect(failure?.message).toBe("File not found, or you don't have access to it");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should return NotFoundError for file with non-Uploaded status",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload({ status: "Pending" });

        const error = yield* hasAccessToFile({
          fileId: file.id,
          memberId: BRUNO_MEMBER_ID,
        }).pipe(Effect.exit);

        const failure = failureOf(error);
        expect(failure).toBeInstanceOf(NotFoundError);
        expect(failure?.message).toBe("File not found, or you don't have access to it");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should allow team member to access file in a Post",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });

        const result = yield* hasAccessToFile({
          fileId: file.id,
          memberId: BRUNO_MEMBER_ID,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(true));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should deny non-team-member access to file in a Post",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload({
          uploadLocation: "Post",
          locationId: testPostId(0),
        });

        // Fabia is NOT in the "frens" team where testPostId(0) lives
        const error = yield* hasAccessToFile({
          fileId: file.id,
          memberId: FABIA_MEMBER_ID,
        }).pipe(Effect.exit);

        const failure = failureOf(error);
        expect(failure).toBeInstanceOf(NotAllowedError);
        expect(failure?.message).toBe("You don't have access to this post");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should allow sender to access file in a Message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = createId();
        yield* db.memberChatMessage.create({
          data: {
            id: messageId,
            content: { type: "doc", content: [] },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        });
        const file = yield* createFileUpload({
          uploadLocation: "Message",
          locationId: messageId,
        });

        const result = yield* hasAccessToFile({
          fileId: file.id,
          memberId: BRUNO_MEMBER_ID,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(true));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should allow receiver to access file in a Message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = createId();
        yield* db.memberChatMessage.create({
          data: {
            id: messageId,
            content: { type: "doc", content: [] },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        });
        const file = yield* createFileUpload({
          uploadLocation: "Message",
          locationId: messageId,
        });

        const result = yield* hasAccessToFile({
          fileId: file.id,
          memberId: FABIA_MEMBER_ID,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(true));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should deny third party access to file in a Message",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = createId();
        yield* db.memberChatMessage.create({
          data: {
            id: messageId,
            content: { type: "doc", content: [] },
            fromMemberId: BRUNO_MEMBER_ID,
            toMemberId: FABIA_MEMBER_ID,
          },
        });
        const file = yield* createFileUpload({
          uploadLocation: "Message",
          locationId: messageId,
        });

        // Austin is neither sender nor receiver
        const error = yield* hasAccessToFile({
          fileId: file.id,
          memberId: AUSTIN_MEMBER_ID,
        }).pipe(Effect.exit);

        const failure = failureOf(error);
        expect(failure).toBeInstanceOf(NotFoundError);
        expect(failure?.message).toBe("Message not found, or you don't have access to it");
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should allow team member to access file in a Comment via parent Post",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const commentId = createId();
        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: commentId,
            content: { type: "doc", content: [] },
            postId: testPostId(0),
            authorId: BRUNO_MEMBER_ID,
          },
        });
        const file = yield* createFileUpload({
          uploadLocation: "Comment",
          locationId: commentId,
        });

        // Austin is in "frens" team (admin), so has access via the parent post
        const result = yield* hasAccessToFile({
          fileId: file.id,
          memberId: AUSTIN_MEMBER_ID,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.succeed(true));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "allows only the owner to access a draft file and rejects live access",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const draftId = createId();
        yield* db.postDraft.create({
          data: {
            id: draftId,
            memberId: BRUNO_MEMBER_ID,
            title: validParagraphContent,
            content: validParagraphContent,
          },
        });
        const file = yield* createFileUpload({
          uploadLocation: "PostDraft",
          locationId: draftId,
        });

        const owner = yield* hasAccessToFile({
          fileId: file.id,
          memberId: BRUNO_MEMBER_ID,
        }).pipe(Effect.exit);
        const foreign = yield* hasAccessToFile({
          fileId: file.id,
          memberId: FABIA_MEMBER_ID,
        }).pipe(Effect.exit);
        const live = yield* assertFileLocationAccess({
          file,
          policy: { kind: "live" },
        }).pipe(Effect.exit);

        expect(owner).toStrictEqual(Exit.succeed(true));
        expect(failureOf(foreign)).toBeInstanceOf(NotFoundError);
        expect(failureOf(live)).toBeInstanceOf(NotFoundError);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "allows active circle members and live access to a Slack archive file",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const chatImport = yield* db.chatImport.create({
          data: { organizationId: REINTERSECT_ORG_ID, provider: "slack", source: "export" },
        });
        const message = yield* db.chatArchiveMessage.create({
          data: {
            id: `sam_${createId()}`,
            organizationId: REINTERSECT_ORG_ID,
            importId: chatImport.id,
            provider: "slack",
            teamId: FRENS_TEAM_ID,
            sourceChannelId: "C0001",
            sourceChannelName: "frens",
            sourceMessageId: "1700000000.000100",
            kind: "message",
            plainText: "Hello from Slack",
            createdAt: new Date("2026-09-01T00:00:00.000Z"),
          },
        });
        const file = yield* createFileUpload({
          uploadLocation: "ChatArchive",
          locationId: message.id,
        });

        const member = yield* hasAccessToFile({
          fileId: file.id,
          memberId: AUSTIN_MEMBER_ID,
        }).pipe(Effect.exit);
        const outsider = yield* hasAccessToFile({
          fileId: file.id,
          memberId: FABIA_MEMBER_ID,
        }).pipe(Effect.exit);
        const live = yield* assertFileLocationAccess({
          file,
          policy: { kind: "live" },
        }).pipe(Effect.exit);

        expect(member).toStrictEqual(Exit.succeed(true));
        expect(failureOf(outsider)).toBeInstanceOf(NotFoundError);
        expect(live).toStrictEqual(Exit.succeed(true));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "denies a Slack archive file whose message no longer exists",
    Effect.fn(
      function* () {
        const file = yield* createFileUpload({
          uploadLocation: "ChatArchive",
          locationId: "sam_missing",
        });

        const result = yield* hasAccessToFile({
          fileId: file.id,
          memberId: BRUNO_MEMBER_ID,
        }).pipe(Effect.exit);

        expect(failureOf(result)).toBeInstanceOf(NotFoundError);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
