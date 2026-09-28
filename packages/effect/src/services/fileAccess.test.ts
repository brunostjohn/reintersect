import type { FileLocationAccessOptions } from "./fileAccess";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Exit, Layer } from "effect";
import { assertFileLocationAccess } from "./fileAccess";

const MEMBER_ID = "member-owner";

const ALLOWED_CIRCLE_ID = "circle-allowed";

const POSTS: Record<string, { readonly teamId: string }> = {
  "post-allowed": { teamId: ALLOWED_CIRCLE_ID },
  "post-outside": { teamId: "circle-outside" },
};

const REPLIES: Record<string, { readonly postId: string }> = {
  "reply-allowed": { postId: "post-allowed" },
  "reply-outside": { postId: "post-outside" },
};

const SLACK_ARCHIVE_MESSAGES: Record<string, { readonly teamId: string }> = {
  "archive-allowed": { teamId: ALLOWED_CIRCLE_ID },
  "archive-outside": { teamId: "circle-outside" },
};

interface IdQuery {
  readonly where: { readonly id: string };
}

interface CircleScopedQuery {
  readonly where: { readonly id: string; readonly teamId: { readonly in: ReadonlyArray<string> } };
}

const memberBasis = (model: string) => () =>
  Effect.dieMessage(`${model} is a member basis and must not be read under the circles policy`);

const circlesDb = Layer.succeed(PrismaService, {
  teamMessageBoardPost: {
    findFirst: ({ where }: IdQuery) => Effect.succeed(POSTS[where.id] ?? null),
  },
  teamMessageBoardPostComment: {
    findFirst: ({ where }: IdQuery) => Effect.succeed(REPLIES[where.id] ?? null),
  },
  slackArchiveMessage: {
    findFirst: ({ where }: CircleScopedQuery) =>
      Effect.succeed(
        where.teamId.in.includes(SLACK_ARCHIVE_MESSAGES[where.id]?.teamId ?? "")
          ? { id: where.id }
          : null,
      ),
  },
  memberChatMessage: { findFirst: memberBasis("memberChatMessage") },
  postDraft: { findFirst: memberBasis("postDraft") },
  teamMember: { findFirst: memberBasis("teamMember") },
  member: { findUnique: memberBasis("member") },
  memberAgentConversationAttachment: {
    findFirst: memberBasis("memberAgentConversationAttachment"),
  },
} as never);

const policy = { kind: "circles", circleIds: [ALLOWED_CIRCLE_ID] } as const;

const fileAt = (
  uploadLocation: FileLocationAccessOptions["file"]["uploadLocation"],
  locationId: string | null,
) => ({ id: "file-1", locationId, memberId: MEMBER_ID, uploadLocation });

const access = (file: FileLocationAccessOptions["file"]) =>
  assertFileLocationAccess({ file, policy }).pipe(Effect.provide(circlesDb));

const refusal = (file: FileLocationAccessOptions["file"]) =>
  access(file).pipe(
    Effect.flip,
    Effect.map(({ _tag }) => _tag),
  );

describe("assertFileLocationAccess with the circles policy", () => {
  it.effect("grants a file on a conversation in an allowed circle", () =>
    Effect.gen(function* () {
      expect(yield* Effect.exit(access(fileAt("Post", "post-allowed")))).toStrictEqual(
        Exit.succeed(true),
      );
    }),
  );

  it.effect("grants a file on a reply in an allowed circle", () =>
    Effect.gen(function* () {
      expect(yield* Effect.exit(access(fileAt("Comment", "reply-allowed")))).toStrictEqual(
        Exit.succeed(true),
      );
    }),
  );

  it.effect("refuses conversations and replies in a circle outside the set", () =>
    Effect.gen(function* () {
      expect(yield* refusal(fileAt("Post", "post-outside"))).toBe("NotFoundError");
      expect(yield* refusal(fileAt("Comment", "reply-outside"))).toBe("NotFoundError");
    }),
  );

  it.effect("grants an archived Slack message file only in an allowed circle", () =>
    Effect.gen(function* () {
      expect(yield* Effect.exit(access(fileAt("SlackArchive", "archive-allowed")))).toStrictEqual(
        Exit.succeed(true),
      );
      expect(yield* refusal(fileAt("SlackArchive", "archive-outside"))).toBe("NotFoundError");
    }),
  );

  it.effect("refuses an empty allowed set", () =>
    Effect.gen(function* () {
      const error = yield* assertFileLocationAccess({
        file: fileAt("Post", "post-allowed"),
        policy: { kind: "circles", circleIds: [] },
      }).pipe(Effect.provide(circlesDb), Effect.flip);

      expect(error._tag).toBe("NotFoundError");
    }),
  );

  it.effect("refuses direct message and draft files without reading any member basis", () =>
    Effect.gen(function* () {
      expect(yield* refusal(fileAt("Message", "message-1"))).toBe("NotFoundError");
      expect(yield* refusal(fileAt("PostDraft", "draft-1"))).toBe("NotFoundError");
    }),
  );

  it.effect("refuses an unplaced file the member owns and agent conversation files", () =>
    Effect.gen(function* () {
      expect(yield* refusal(fileAt(null, null))).toBe("NotFoundError");
    }),
  );
});
