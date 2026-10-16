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

interface StoredBlock {
  readonly teamId: string | null;
  readonly postId: string | null;
  readonly commentId: string | null;
  readonly assetIds: ReadonlyArray<string>;
}

const INTEGRATION_BLOCKS: Record<string, StoredBlock> = {
  "block-allowed": {
    teamId: ALLOWED_CIRCLE_ID,
    postId: "post-allowed",
    commentId: null,
    assetIds: ["file-1"],
  },
  "block-in-reply": {
    teamId: ALLOWED_CIRCLE_ID,
    postId: null,
    commentId: "reply-allowed",
    assetIds: ["file-1"],
  },
  "block-without-image": {
    teamId: ALLOWED_CIRCLE_ID,
    postId: "post-allowed",
    commentId: null,
    assetIds: ["file-2"],
  },
  "block-outside": {
    teamId: "circle-outside",
    postId: "post-outside",
    commentId: null,
    assetIds: ["file-1"],
  },
  "block-unplaced": {
    teamId: ALLOWED_CIRCLE_ID,
    postId: null,
    commentId: null,
    assetIds: ["file-1"],
  },
  "block-in-message": { teamId: null, postId: null, commentId: null, assetIds: ["file-1"] },
};

const blockTreeOf = (assetIds: ReadonlyArray<string>) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy" },
  content: assetIds.map((assetId) => ({ type: "uiImage", attrs: { assetId } })),
});

const BLOCK_MIRRORS: Record<string, { readonly teamId: string }> = {
  mirror_allowed: { teamId: ALLOWED_CIRCLE_ID },
  mirror_outside: { teamId: "circle-outside" },
};

interface IdQuery {
  readonly where: { readonly id: string };
}

interface CircleScopedQuery {
  readonly where: { readonly id: string; readonly teamId: { readonly in: ReadonlyArray<string> } };
}

type PlacementClause = Partial<Record<"postId" | "commentId", { readonly not: null }>>;

interface BlockCircleQuery {
  readonly where: CircleScopedQuery["where"] & { readonly OR: ReadonlyArray<PlacementClause> };
}

const placedBy = (block: StoredBlock) => (clause: PlacementClause) =>
  (clause.postId === undefined || block.postId !== null) &&
  (clause.commentId === undefined || block.commentId !== null);

const memberBasis = (model: string) => () =>
  Effect.dieMessage(`${model} is a member basis and must not be read under the circles policy`);

const circlesDb = Layer.succeed(PrismaService, {
  teamMessageBoardPost: {
    findFirst: ({ where }: IdQuery) => Effect.succeed(POSTS[where.id] ?? null),
  },
  teamMessageBoardPostComment: {
    findFirst: ({ where }: IdQuery) => Effect.succeed(REPLIES[where.id] ?? null),
  },
  chatArchiveMessage: {
    findFirst: ({ where }: CircleScopedQuery) =>
      Effect.succeed(
        where.teamId.in.includes(SLACK_ARCHIVE_MESSAGES[where.id]?.teamId ?? "")
          ? { id: where.id }
          : null,
      ),
  },
  integrationBlock: {
    findFirst: ({ where }: BlockCircleQuery) => {
      const block = INTEGRATION_BLOCKS[where.id];

      return Effect.succeed(
        block && where.teamId.in.includes(block.teamId ?? "") && where.OR.some(placedBy(block))
          ? { id: where.id, tree: blockTreeOf(block.assetIds) }
          : null,
      );
    },
  },
  integrationBlockMirror: {
    findFirst: ({ where }: CircleScopedQuery) =>
      Effect.succeed(
        where.teamId.in.includes(BLOCK_MIRRORS[where.id]?.teamId ?? "") ? { id: where.id } : null,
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
      expect(yield* Effect.exit(access(fileAt("ChatArchive", "archive-allowed")))).toStrictEqual(
        Exit.succeed(true),
      );
      expect(yield* refusal(fileAt("ChatArchive", "archive-outside"))).toBe("NotFoundError");
    }),
  );

  it.effect(
    "grants an integration block image shown publicly on a conversation in an allowed circle",
    () =>
      Effect.gen(function* () {
        expect(
          yield* Effect.exit(access(fileAt("IntegrationBlock", "block-allowed"))),
        ).toStrictEqual(Exit.succeed(true));
        expect(
          yield* Effect.exit(access(fileAt("IntegrationBlock", "block-in-reply"))),
        ).toStrictEqual(Exit.succeed(true));
        expect(yield* refusal(fileAt("IntegrationBlock", "block-outside"))).toBe("NotFoundError");
        expect(yield* refusal(fileAt("IntegrationBlock", "block-unplaced"))).toBe("NotFoundError");
        expect(yield* refusal(fileAt("IntegrationBlock", "block-in-message"))).toBe(
          "NotFoundError",
        );
        expect(yield* refusal(fileAt("IntegrationBlock", "block-without-image"))).toBe(
          "NotFoundError",
        );
      }),
  );

  it.effect("grants an image of another workspace's block snapshot only in an allowed circle", () =>
    Effect.gen(function* () {
      expect(
        yield* Effect.exit(access(fileAt("IntegrationBlockMirror", "mirror_allowed"))),
      ).toStrictEqual(Exit.succeed(true));
      expect(yield* refusal(fileAt("IntegrationBlockMirror", "mirror_outside"))).toBe(
        "NotFoundError",
      );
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
