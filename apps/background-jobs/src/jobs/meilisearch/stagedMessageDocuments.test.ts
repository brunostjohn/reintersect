import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FRENS_TEAM_ID,
  PrismaService,
} from "@reintersect/database";
import { S3TestLayer } from "@reintersect/effect/test";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { loadCommentDocument, loadLiveCommentDocumentIds } from "./commentDocuments";
import {
  loadDirectMessageDocument,
  loadLiveDirectMessageDocumentIds,
} from "./directMessageDocuments";

const TEST_TIMEOUT = { timeout: 60_000 };

const PUBLISHED_COMMENT_ID = "staged-search-published-comment";

const STAGED_COMMENT_ID = "staged-search-staged-comment";

const PUBLISHED_DM_ID = "staged-search-published-dm";

const STAGED_DM_ID = "staged-search-staged-dm";

const textContent = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const searchLayer = () => Layer.merge(createAllDbsLayer({ seed: true }), S3TestLayer);

const seedCircleMessages = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.createMany({
    data: [
      {
        id: PUBLISHED_COMMENT_ID,
        teamId: FRENS_TEAM_ID,
        postId: null,
        filing: "pending",
        authorId: BRUNO_MEMBER_ID,
        content: textContent("The launch checklist is ready"),
      },
      {
        id: STAGED_COMMENT_ID,
        teamId: FRENS_TEAM_ID,
        postId: null,
        filing: "pending",
        authorId: BRUNO_MEMBER_ID,
        content: textContent("Here are the receipts"),
        uploadStaged: true,
      },
    ],
  });
});

const seedDirectMessages = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.memberChatMessage.createMany({
    data: [
      {
        id: PUBLISHED_DM_ID,
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: AUSTIN_MEMBER_ID,
        content: textContent("Lunch at noon?"),
      },
      {
        id: STAGED_DM_ID,
        fromMemberId: BRUNO_MEMBER_ID,
        toMemberId: AUSTIN_MEMBER_ID,
        content: textContent("Photos from the offsite"),
        uploadStaged: true,
      },
    ],
  });
});

describe("search documents for a message still uploading", () => {
  it.effect(
    "leave a staged circle message out of the comments index and keep its published sibling",
    () =>
      Effect.gen(function* () {
        yield* seedCircleMessages;

        const published = yield* loadCommentDocument(PUBLISHED_COMMENT_ID);
        const staged = yield* loadCommentDocument(STAGED_COMMENT_ID);
        const live = yield* loadLiveCommentDocumentIds([PUBLISHED_COMMENT_ID, STAGED_COMMENT_ID]);

        expect(Option.map(published, ({ id }) => id)).toEqual(Option.some(PUBLISHED_COMMENT_ID));
        expect(Option.isNone(staged)).toBe(true);
        expect(live).toEqual([PUBLISHED_COMMENT_ID]);
      }).pipe(Effect.provide(searchLayer())),
    TEST_TIMEOUT,
  );

  it.effect(
    "leave a staged direct message out of the direct messages index and keep its published sibling",
    () =>
      Effect.gen(function* () {
        yield* seedDirectMessages;

        const published = yield* loadDirectMessageDocument(PUBLISHED_DM_ID);
        const staged = yield* loadDirectMessageDocument(STAGED_DM_ID);
        const live = yield* loadLiveDirectMessageDocumentIds([PUBLISHED_DM_ID, STAGED_DM_ID]);

        expect(Option.map(published, ({ id }) => id)).toEqual(Option.some(PUBLISHED_DM_ID));
        expect(Option.isNone(staged)).toBe(true);
        expect(live).toEqual([PUBLISHED_DM_ID]);
      }).pipe(Effect.provide(searchLayer())),
    TEST_TIMEOUT,
  );
});
