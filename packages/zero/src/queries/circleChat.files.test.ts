import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  FRENS_TEAM_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { filePreviewKind } from "@reintersect/effect/types";
import { Array, Effect, Match, Option, Order } from "effect";
import { createAllDbsLayer, runZQL, validParagraphContent } from "#__test__/index";
import { circleChatQueries } from "#queries/circleChat";

const fabiaCtx = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const SHARED_AT = Date.UTC(2026, 9, 12, 9, 0);

const FILE_TYPES = ["media", "pdf", "doc", "sheet", "slides", "other"] as const;

type FileType = (typeof FILE_TYPES)[number];

interface SeedFileOptions {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly minutes?: number;
  readonly memberId?: string;
  readonly teamId?: string;
  readonly commentId?: string;
}

interface FilesOptions {
  readonly teamId?: string;
  readonly type?: FileType;
  readonly search?: string;
  readonly dir?: "forward" | "backward";
  readonly limit?: number;
  readonly start?: { readonly id: string; readonly createdAt: number } | null;
  readonly inclusive?: boolean;
}

const MATRIX: ReadonlyArray<readonly [string, string]> = [
  ["hero.png", "image/png"],
  ["photo.PNG", "application/octet-stream"],
  ["scan", "IMAGE/JPEG"],
  ["clip.mp4", "video/mp4"],
  ["poster.pdf", "video/mp4"],
  ["shout", "VIDEO/MP4"],
  ["launch-plan.pdf", "application/octet-stream"],
  ["brief", "application/pdf; charset=binary"],
  ["deck.key", "text/plain"],
  ["deck.key", "application/x-iwork-keynote-sffkey"],
  ["Dockerfile", "application/octet-stream"],
  ["infra/Makefile", "application/octet-stream"],
  ["config", "application/json"],
  ["readme", "text/markdown"],
  ["dpa.docx", "application/octet-stream"],
  ["memo", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ["proposal.pages", "application/octet-stream"],
  ["signups.csv", "text/csv"],
  ["export", "text/csv; charset=utf-8"],
  ["model.xlsx", "application/octet-stream"],
  ["all-hands.pptx", "application/octet-stream"],
  ["legacy", "application/vnd.ms-powerpoint"],
  ["song.mp3", "audio/mpeg"],
  ["voice", "audio/ogg"],
  ["brand.woff2", "application/octet-stream"],
  ["press-kit.zip", "application/zip"],
  ["blob", "application/octet-stream"],
];

const expectedType = (fileName: string, mimeType: string): FileType =>
  mimeType.startsWith("video/")
    ? "media"
    : Match.value(filePreviewKind({ fileName, mimeType })).pipe(
        Match.when("image", (): FileType => "media"),
        Match.when("pdf", (): FileType => "pdf"),
        Match.whenOr("document", "text", "iwork", (): FileType => "doc"),
        Match.when("spreadsheet", (): FileType => "sheet"),
        Match.when("presentation", (): FileType => "slides"),
        Match.orElse((): FileType => "other"),
      );

const seedFile = Effect.fn("test.seedFile")(function* ({
  id,
  fileName,
  mimeType,
  minutes = 0,
  memberId = BRUNO_MEMBER_ID,
  teamId = ALL_HANDS_TEAM_ID,
  commentId,
}: SeedFileOptions) {
  const db = yield* PrismaService;

  yield* db.fileUpload.create({
    data: {
      id,
      fileName,
      mimeType,
      fileSize: 1024,
      memberId,
      bucket: "uploads",
      objectUrl: `uploads/${id}`,
      status: "Uploaded",
      teamId,
      commentId: commentId ?? null,
      createdAt: new Date(SHARED_AT + minutes * 60_000),
    },
  });

  return id;
});

const seedConversationMessage = Effect.fn("test.seedConversationMessage")(function* (
  title: string,
) {
  const db = yield* PrismaService;
  const postId = "files-pricing-review";
  const commentId = "files-pricing-review-message";

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: validParagraphContent,
      content: validParagraphContent,
      fromChat: true,
    },
  });
  yield* db.conversationCard.create({
    data: { id: postId, teamId: ALL_HANDS_TEAM_ID, titleText: title },
  });
  yield* db.teamMessageBoardPostComment.create({
    data: {
      id: commentId,
      postId,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      content: validParagraphContent,
    },
  });

  return commentId;
});

const filesFor = ({
  teamId = ALL_HANDS_TEAM_ID,
  dir = "backward",
  limit = 100,
  start = null,
  ...filters
}: FilesOptions = {}) =>
  runZQL(
    circleChatQueries.files.fn({ args: { teamId, ...filters, dir, limit, start }, ctx: fabiaCtx }),
  ).pipe(Effect.map(Array.map(({ id }) => id)));

describe("circleChat.files", () => {
  it.effect(
    "files each upload under exactly the type the Files view shows it as",
    Effect.fn(
      function* () {
        const seeded = yield* Effect.forEach(MATRIX, ([fileName, mimeType], index) =>
          seedFile({ id: `matrix-${index}`, fileName, mimeType, minutes: index }),
        );
        const byType = yield* Effect.forEach(FILE_TYPES, (type) =>
          filesFor({ type }).pipe(
            Effect.map((ids) => [type, Array.sort(ids, Order.string)] as const),
          ),
        );
        const expected = Array.map(
          FILE_TYPES,
          (type) =>
            [
              type,
              Array.sort(
                Array.filterMap(MATRIX, ([fileName, mimeType], index) =>
                  expectedType(fileName, mimeType) === type
                    ? Option.some(`matrix-${index}`)
                    : Option.none(),
                ),
                Order.string,
              ),
            ] as const,
        );

        expect(byType).toStrictEqual(expected);
        expect(Array.every(expected, ([, ids]) => ids.length > 0)).toBe(true);
        expect(
          Array.sort(
            Array.flatMap(byType, ([, ids]) => ids),
            Order.string,
          ),
        ).toStrictEqual(Array.sort(seeded, Order.string));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "searches file names, who shared them and the conversation they're in",
    Effect.fn(
      function* () {
        const commentId = yield* seedConversationMessage("Quarterly pricing review");

        yield* seedFile({ id: "plan", fileName: "Launch-Plan.pdf", mimeType: "application/pdf" });
        yield* seedFile({
          id: "fabia-notes",
          fileName: "notes.txt",
          mimeType: "text/plain",
          memberId: FABIA_MEMBER_ID,
        });
        yield* seedFile({
          id: "review",
          fileName: "numbers.xlsx",
          mimeType: "application/octet-stream",
          memberId: FABIA_MEMBER_ID,
          commentId,
        });
        yield* seedFile({ id: "percent", fileName: "100%-done.txt", mimeType: "text/plain" });
        yield* seedFile({ id: "thousand", fileName: "1000-done.txt", mimeType: "text/plain" });

        expect(yield* filesFor({ search: "launch-plan" })).toStrictEqual(["plan"]);
        expect(Array.sort(yield* filesFor({ search: "St John" }), Order.string)).toStrictEqual(
          Array.sort(["plan", "percent", "thousand"], Order.string),
        );
        expect(yield* filesFor({ search: "quarterly" })).toStrictEqual(["review"]);
        expect(yield* filesFor({ search: "100%" })).toStrictEqual(["percent"]);
        expect(yield* filesFor({ search: "quarterly", type: "pdf" })).toStrictEqual([]);
        expect(yield* filesFor({ search: "quarterly", type: "sheet" })).toStrictEqual(["review"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "pages newest first on createdAt then id, both ways from a cursor",
    Effect.fn(
      function* () {
        yield* seedFile({ id: "a", fileName: "a.pdf", mimeType: "application/pdf", minutes: 1 });
        yield* seedFile({ id: "b", fileName: "b.pdf", mimeType: "application/pdf", minutes: 2 });
        yield* seedFile({ id: "c", fileName: "c.pdf", mimeType: "application/pdf", minutes: 2 });
        yield* seedFile({ id: "d", fileName: "d.pdf", mimeType: "application/pdf", minutes: 3 });

        const cursor = { id: "c", createdAt: SHARED_AT + 2 * 60_000 };

        expect(yield* filesFor({ limit: 2 })).toStrictEqual(["d", "c"]);
        expect(yield* filesFor({ limit: 2, start: cursor })).toStrictEqual(["b", "a"]);
        expect(yield* filesFor({ limit: 2, start: cursor, inclusive: true })).toStrictEqual([
          "c",
          "b",
        ]);
        expect(yield* filesFor({ dir: "forward", limit: 2, start: cursor })).toStrictEqual(["d"]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "shows a circle's files only to its members, one at a time by id too",
    Effect.fn(
      function* () {
        yield* seedFile({ id: "mine", fileName: "plan.pdf", mimeType: "application/pdf" });
        yield* seedFile({
          id: "private",
          fileName: "secret.pdf",
          mimeType: "application/pdf",
          teamId: FRENS_TEAM_ID,
        });

        const one = (teamId: string, id: string) =>
          runZQL(circleChatQueries.file.fn({ args: { teamId, id }, ctx: fabiaCtx }));

        expect(yield* filesFor({ teamId: FRENS_TEAM_ID })).toStrictEqual([]);
        expect((yield* one(ALL_HANDS_TEAM_ID, "mine"))?.id).toBe("mine");
        expect(yield* one(FRENS_TEAM_ID, "private")).toBeUndefined();
        expect(yield* one(ALL_HANDS_TEAM_ID, "private")).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
