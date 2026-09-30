import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  testPostId,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { documentNode, textParagraphNode } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException } from "@reintersect/zero/effect/errors";
import { Effect, Exit, Option } from "effect";
import {
  createServerTestLayer,
  MockConfigProvider,
  runMutator,
  validParagraphContent,
} from "#__test__/index";
import { commentServerMutators } from "#mutations/server/comment";
import { postServerMutators } from "#mutations/server/post";
import { rejectInvalidTables } from "#mutations/server/tableValidation";

type CellType = "tableHeader" | "tableCell";

type RejectedCase = readonly [string, JSONContent, string];

const EVENT_TEST_TIME = Date.now();

const TEST_POST_ID = "test-post-a1b2c3d4";

const TITLE = documentNode([textParagraphNode("Test Post")]);

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const TOO_MANY_COLUMNS = "Tables can have at most 20 columns";
const INVALID_SPAN = "Table cells can span 1 to 20 rows or columns";
const INVALID_COLUMN_WIDTH =
  "Table column widths must be whole pixels from 40 to 1200, one per column";
const INVALID_ALIGN = "Table cell alignment must be left, center or right";
const INVALID_CELL_ATTRS = "Table cell attributes are invalid";

const CSS_COLUMN_WIDTH = "100px;background:url(x)";

const cellOf =
  (type: CellType) =>
  (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({
    type,
    attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, ...attrs },
    content: [textParagraphNode(text)],
  });

const th = cellOf("tableHeader");
const td = cellOf("tableCell");
const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
const table = (...rows: JSONContent[]): JSONContent => ({ type: "table", content: rows });

const tableDocument = (...rows: JSONContent[]) =>
  documentNode([textParagraphNode("Numbers"), table(...rows)]);

const HEADER_ROW = row(th("Metric"), th("Q1"), th("Q2"));

const VALID_TABLE = tableDocument(
  HEADER_ROW,
  row(td("Revenue"), td("10"), td("20", { align: "right" })),
  row(td("Cost"), td("4"), td("8", { colwidth: [120] })),
);

const WIDE_TABLE = tableDocument(
  row(...Array.from({ length: 21 }, (_, index) => th(`Column ${index + 1}`))),
);

const LONE_WIDE_SPAN_TABLE = tableDocument(
  HEADER_ROW,
  row(td("Revenue", { colspan: 50 })),
  row(td("Cost"), td("4"), td("8")),
);

const CSS_WIDTH_TABLE = tableDocument(
  HEADER_ROW,
  row(td("Revenue"), td("10", { colwidth: CSS_COLUMN_WIDTH }), td("20")),
);

const rejectedTables = (message: string) =>
  Exit.fail(new InvalidArgumentException({ argumentName: "content", message }));

describe("rejectInvalidTables", () => {
  it.effect.each<readonly [string, JSONContent]>([
    ["a document without a table", documentNode([textParagraphNode("No grid here")])],
    ["a 3×3 table with a header row", VALID_TABLE],
  ])("accepts %s", ([, content]) =>
    Effect.gen(function* () {
      expect(yield* rejectInvalidTables(content).pipe(Effect.exit)).toStrictEqual(
        Exit.succeed(undefined),
      );
    }),
  );

  it.effect.each<RejectedCase>([
    ["21 columns", WIDE_TABLE, TOO_MANY_COLUMNS],
    [
      "201 rows",
      tableDocument(...Array.from({ length: 201 }, () => row(td("x")))),
      "Tables can have at most 200 rows",
    ],
    ["a lone cell spanning 50 columns", LONE_WIDE_SPAN_TABLE, INVALID_SPAN],
    [
      "a span of 50 beside other cells",
      tableDocument(HEADER_ROW, row(td("Revenue"), td("10", { colspan: 50 }), td("20"))),
      `${TOO_MANY_COLUMNS}. ${INVALID_SPAN}`,
    ],
    ["a string colspan", tableDocument(row(th("A", { colspan: "2" }), th("B"))), INVALID_SPAN],
    ["a fractional rowspan", tableDocument(row(th("A", { rowspan: 1.5 }))), INVALID_SPAN],
    ["CSS in a column width", CSS_WIDTH_TABLE, INVALID_COLUMN_WIDTH],
    [
      "a column width count that differs from the span",
      tableDocument(row(th("A", { colspan: 2, colwidth: [120] }))),
      INVALID_COLUMN_WIDTH,
    ],
    ["an unknown alignment", tableDocument(row(th("A", { align: "justify" }))), INVALID_ALIGN],
    [
      "a hostile cell in a table nested inside a cell",
      tableDocument(row({ ...th("Outer"), content: [table(row(td("Inner", { colspan: 5000 })))] })),
      INVALID_SPAN,
    ],
    [
      "a 21-column table nested inside a cell",
      tableDocument(
        row({
          ...th("Outer"),
          content: [table(row(...Array.from({ length: 21 }, (_, index) => td(`c${index}`))))],
        }),
      ),
      TOO_MANY_COLUMNS,
    ],
    [
      "a hostile cell outside any table",
      documentNode([td("Loose", { colwidth: CSS_COLUMN_WIDTH })]),
      INVALID_COLUMN_WIDTH,
    ],
    [
      "a cell whose attributes are not an object",
      tableDocument(row({ ...td("Shapeless"), attrs: [] })),
      INVALID_CELL_ATTRS,
    ],
  ])("rejects %s", ([, content, message]) =>
    Effect.gen(function* () {
      expect(yield* rejectInvalidTables(content).pipe(Effect.exit)).toStrictEqual(
        rejectedTables(message),
      );
    }),
  );
});

const createPost = (content: JSONContent) =>
  runMutator(postServerMutators.create, {
    args: {
      createdAt: EVENT_TEST_TIME,
      eventId: createUlid(EVENT_TEST_TIME),
      id: TEST_POST_ID,
      title: TITLE,
      content,
      teamSlug: "frens",
    },
    ctx: BRUNO_CTX,
  });

const findCreatedPost = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPost.findUnique({ where: { id: TEST_POST_ID } });
});

describe("[zero.server] post tables", () => {
  it.effect(
    "create rejects 21 columns and writes nothing",
    Effect.fn(
      function* () {
        const result = yield* createPost(WIDE_TABLE).pipe(Effect.exit);

        expect(result).toStrictEqual(rejectedTables(TOO_MANY_COLUMNS));
        expect(yield* findCreatedPost).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "create rejects CSS in a column width and writes nothing",
    Effect.fn(
      function* () {
        const result = yield* createPost(CSS_WIDTH_TABLE).pipe(Effect.exit);

        expect(result).toStrictEqual(rejectedTables(INVALID_COLUMN_WIDTH));
        expect(yield* findCreatedPost).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "edit rejects a 50-column span and leaves the post unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        const before = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: testPostId(0) } })
          .pipe(Effect.andThen(Option.fromNullable));
        const result = yield* runMutator(postServerMutators.edit, {
          args: { id: testPostId(0), title: TITLE, content: LONE_WIDE_SPAN_TABLE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const after = yield* db.teamMessageBoardPost
          .findFirst({ where: { id: testPostId(0) } })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(result).toStrictEqual(rejectedTables(INVALID_SPAN));
        expect(after.content).toEqual(before.content);
        expect(after.editedAt).toEqual(before.editedAt);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "create stores a 3×3 table with a header row",
    Effect.fn(
      function* () {
        const result = yield* createPost(VALID_TABLE).pipe(Effect.exit);
        const stored = yield* findCreatedPost;

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(stored?.content).toEqual(VALID_TABLE);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

const createReply = (id: string, content: JSONContent) =>
  runMutator(commentServerMutators.create, {
    args: {
      createdAt: EVENT_TEST_TIME,
      eventId: createUlid(EVENT_TEST_TIME),
      threadSubscriberId: createId(),
      postSubscriberId: createId(),
      id,
      postId: testPostId(0),
      content,
    },
    ctx: BRUNO_CTX,
  });

const findReply = Effect.fn("findReply")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.teamMessageBoardPostComment.findUnique({ where: { id } });
});

describe("[zero.server] comment tables", () => {
  it.effect(
    "create rejects 21 columns and inserts nothing",
    Effect.fn(
      function* () {
        const id = createId();

        const result = yield* createReply(id, WIDE_TABLE).pipe(Effect.exit);

        expect(result).toStrictEqual(rejectedTables(TOO_MANY_COLUMNS));
        expect(yield* findReply(id)).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "create rejects CSS in a column width and inserts nothing",
    Effect.fn(
      function* () {
        const id = createId();

        const result = yield* createReply(id, CSS_WIDTH_TABLE).pipe(Effect.exit);

        expect(result).toStrictEqual(rejectedTables(INVALID_COLUMN_WIDTH));
        expect(yield* findReply(id)).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "edit rejects a 50-column span and leaves the reply unchanged",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const id = createId();

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id,
            postId: testPostId(0),
            content: validParagraphContent,
            authorId: BRUNO_MEMBER_ID,
          },
        });

        const result = yield* runMutator(commentServerMutators.edit, {
          args: { id, content: LONE_WIDE_SPAN_TABLE },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const stored = yield* findReply(id);

        expect(result).toStrictEqual(rejectedTables(INVALID_SPAN));
        expect(stored?.content).toEqual(validParagraphContent);
        expect(stored?.editedAt).toBeNull();
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "create stores a 3×3 table with a header row",
    Effect.fn(
      function* () {
        const id = createId();

        const result = yield* createReply(id, VALID_TABLE).pipe(Effect.exit);
        const stored = yield* findReply(id);

        expect(result).toStrictEqual(Exit.succeed(undefined));
        expect(stored?.content).toEqual(VALID_TABLE);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
