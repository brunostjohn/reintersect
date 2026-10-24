import type { BackfillOutcome, BackfillScope, JsonObject, ProcessBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { QUIET_AFTER } from "@reintersect/chat-structuring/status";
import { PrismaService } from "@reintersect/database";
import { anchorEntryId, conversationMemberId } from "@reintersect/database/circleChat";
import { writeConversationSurface } from "@reintersect/database/circleChat/prisma";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { deterministicUlid } from "@reintersect/database/ulid";
import { surfaceTitle } from "@reintersect/zero/mutations";
import { createAllDbsLayer, PgliteTestService } from "@reintersect/zero/test";
import { Array, Duration, Effect, Option, Order } from "effect";
import { CircleChatSurfacesBackfill } from "./circleChatSurfaces";
import { STAMP_REPLIES_PER_STEP } from "./circleChatSurfacesRows";

const CUTOFF = new Date("2026-10-01T12:00:00.000Z");
const DAY_MS = 86_400_000;
const ORG = "org";
const OTHER_ORG = "other-org";

const daysBefore = (days: number) => new Date(CUTOFF.getTime() - days * DAY_MS);

interface FixturePost {
  readonly id: string;
  readonly teamId: string;
  readonly authorId: string;
  readonly title: unknown;
  readonly aiGeneratedTitle: string | null;
  readonly createdAt: Date;
  readonly eventId: string | null;
  readonly appStreamId: string | null;
  readonly promoted: boolean;
  readonly fromChat: boolean;
  readonly mergedIntoPostId: string | null;
  readonly currentDecisionId: string | null;
}

const fixturePost = (id: string, overrides: Partial<FixturePost>): FixturePost => ({
  id,
  teamId: "circle",
  authorId: "actor-agent",
  title: null,
  aiGeneratedTitle: null,
  createdAt: daysBefore(2),
  eventId: null,
  appStreamId: null,
  promoted: false,
  fromChat: false,
  mergedIntoPostId: null,
  currentDecisionId: null,
  ...overrides,
});

const text = (value: string) => ({ type: "text", text: value });

const lineTitle = (...nodes: ReadonlyArray<unknown>) => ({
  type: "doc",
  content: [{ type: "paragraph", content: nodes }],
});

const eventAt = (isoDate: string, seed: string) => deterministicUlid(Date.parse(isoDate), seed);

const POSTS = [
  fixturePost("rich", {
    authorId: "ben",
    createdAt: daysBefore(3),
    eventId: eventAt("2026-09-01", "rich"),
    title: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Ship ", marks: [{ type: "bold" }] },
            { type: "mention", attrs: { id: "ana", text: "Ana" } },
            text(" the "),
            {
              type: "text",
              text: "launch  plan",
              marks: [{ type: "italic" }, { type: "link", attrs: { href: "https://example.com" } }],
            },
            { type: "hardBreak" },
            text("this week"),
          ],
        },
        {
          type: "paragraph",
          content: [{ type: "mention", attrs: { id: "ben" } }, text(" signs off")],
        },
      ],
    },
  }),
  fixturePost("active", {
    authorId: "ana",
    createdAt: daysBefore(40),
    eventId: eventAt("2026-08-01", "active"),
    title: lineTitle(text("Launch plan")),
  }),
  fixturePost("decided", {
    createdAt: daysBefore(50),
    currentDecisionId: "decision",
    eventId: "01J9ZZ0000ABCDEFGHJKMNPQRS",
    title: lineTitle(text("Pricing decision")),
  }),
  fixturePost("idle", {
    createdAt: daysBefore(30),
    eventId: "0000000000ABCDEFGHJKMNPQRS",
    title: lineTitle(text(" 　 ")),
  }),
  fixturePost("machine", {
    createdAt: daysBefore(6),
    title: { type: "doc", content: [{ type: "paragraph" }] },
    aiGeneratedTitle: "\n Pricing page \t",
  }),
  fixturePost("emoji", {
    title: lineTitle(
      { type: "emoji", attrs: { name: "reintersect_party" } },
      text(" Launch"),
      { type: "customEmoji", attrs: { id: "custom-1", name: "parrot" } },
      text("day"),
    ),
  }),
  fixturePost("rocket", {
    title: lineTitle({ type: "emoji", attrs: { name: "rocket" } }, text(" Launch")),
  }),
  fixturePost("promoted-app", {
    createdAt: daysBefore(4),
    appStreamId: "stream",
    promoted: true,
    eventId: eventAt("2026-09-02", "promoted-app"),
    title: lineTitle(text("Deploy failed")),
  }),
  fixturePost("hidden-app", {
    appStreamId: "stream",
    eventId: eventAt("2026-09-03", "hidden-app"),
    title: lineTitle(text("Build passed")),
  }),
  fixturePost("chat-made", {
    authorId: "ana",
    fromChat: true,
    eventId: eventAt("2026-09-04", "chat-made"),
    title: lineTitle(text("From chat")),
  }),
  fixturePost("merged", {
    authorId: "ana",
    mergedIntoPostId: "active",
    eventId: eventAt("2026-09-05", "merged"),
    title: lineTitle(text("Merged away")),
  }),
  fixturePost("later", {
    authorId: "ana",
    createdAt: daysBefore(-1),
    eventId: eventAt("2026-10-02", "later"),
    title: lineTitle(text("After the cutoff")),
  }),
  fixturePost("elsewhere", {
    teamId: "connected",
    createdAt: daysBefore(3),
    eventId: eventAt("2026-09-06", "elsewhere"),
    title: lineTitle(text("Connected topic")),
  }),
  fixturePost("shared", {
    teamId: "mirrored",
    authorId: "ana",
    createdAt: daysBefore(3),
    eventId: eventAt("2026-09-07", "shared"),
    title: lineTitle(text("Shared topic")),
  }),
  fixturePost("foreign", {
    teamId: "outside",
    createdAt: daysBefore(3),
    eventId: eventAt("2026-09-08", "foreign"),
    title: lineTitle(text("Another workspace")),
  }),
];

const REPLIES = [
  {
    id: "active-ben",
    postId: "active",
    authorId: "ben",
    createdAt: daysBefore(30),
    internal: false,
  },
  {
    id: "active-ana",
    postId: "active",
    authorId: "ana",
    createdAt: daysBefore(1),
    internal: false,
  },
  {
    id: "active-agent",
    postId: "active",
    authorId: "actor-agent",
    createdAt: daysBefore(0),
    internal: true,
  },
  {
    id: "decided-ana",
    postId: "decided",
    authorId: "ana",
    createdAt: daysBefore(45),
    internal: false,
  },
  { id: "idle-ben", postId: "idle", authorId: "ben", createdAt: daysBefore(25), internal: false },
  { id: "later-ben", postId: "later", authorId: "ben", createdAt: daysBefore(-1), internal: false },
  {
    id: "foreign-agent",
    postId: "foreign",
    authorId: "actor-agent",
    createdAt: daysBefore(2),
    internal: false,
  },
];

const UPLOADS = [
  { id: "upload-post", location: "Post", locationId: "active", createdAt: daysBefore(40) },
  { id: "upload-reply", location: "Comment", locationId: "active-ben", createdAt: daysBefore(30) },
  { id: "upload-late", location: "Post", locationId: "active", createdAt: daysBefore(-1) },
  {
    id: "upload-foreign",
    location: "Comment",
    locationId: "foreign-agent",
    createdAt: daysBefore(2),
  },
];

const FIXTURE_SQL = `
  SET session_replication_role = replica;
  INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId", "createdAt") VALUES
    ('circle', 'Launch', 'rocket', 'launch', '${ORG}', '2026-01-01'),
    ('connected', 'Partners', 'handshake', 'partners', '${ORG}', '2026-01-01'),
    ('mirrored', 'Shared', 'globe', 'shared', '${ORG}', '2026-01-01'),
    ('empty', 'Empty', 'box', 'empty', '${ORG}', '2026-01-01'),
    ('bulk', 'Bulk', 'stack', 'bulk', '${ORG}', '2026-01-01'),
    ('newer', 'Newer', 'clock', 'newer', '${ORG}', '2026-10-02'),
    ('outside', 'Elsewhere', 'map', 'elsewhere', '${OTHER_ORG}', '2026-01-01');
  INSERT INTO "member" ("id", "organizationId", "userId", "role", "updatedAt") VALUES
    ('ana', '${ORG}', 'user-ana', 'member', now()),
    ('ben', '${ORG}', 'user-ben', 'member', now());
  INSERT INTO "Actor" ("id", "kind", "memberId") VALUES
    ('ana', 'member', 'ana'),
    ('ben', 'member', 'ben'),
    ('actor-agent', 'agent', NULL);
  INSERT INTO "TeamConnection" ("id", "updatedAt") VALUES
    ('slack-connection', now()),
    ('workspace-connection', now());
  INSERT INTO "TeamConnectionPeer"
    ("id", "connectionId", "kind", "role", "status", "displayName", "updatedAt", "teamId",
     "chatChannelKind")
  VALUES
    ('connected-own', 'slack-connection', 'reintersect', 'host', 'active', 'Partners', now(),
     'connected', NULL),
    ('connected-slack', 'slack-connection', 'slack', 'peer', 'active', 'Slack', now(), NULL, 'text'),
    ('mirrored-own', 'workspace-connection', 'reintersect', 'host', 'active', 'Shared', now(),
     'mirrored', NULL),
    ('mirrored-peer', 'workspace-connection', 'reintersect', 'peer', 'active', 'Globex', now(),
     NULL, NULL);
  INSERT INTO "TeamMessageBoardPostDecision"
    ("id", "postId", "sourceRunId", "titleText", "document", "summaryText", "createdAt")
  VALUES ('decision', 'decided', 'run', 'Pricing', '{}', 'Summary', '${daysBefore(10).toISOString()}');
  INSERT INTO "TeamMessageBoardPost"
    ("id", "teamId", "authorId", "title", "content", "createdAt", "updatedAt")
  SELECT 'bulk-' || lpad(n::text, 3, '0'), 'bulk', 'ana', '{"type":"doc","content":[]}', '{}',
    '${daysBefore(1).toISOString()}', '${daysBefore(1).toISOString()}'
  FROM generate_series(1, 120) AS n;
`;

const BIG_REPLIES = STAMP_REPLIES_PER_STEP + 5;

const bigReplyId = (n: number) => `big-b-${String(n).padStart(5, "0")}`;

const bigReplyAt = (n: number) => new Date(daysBefore(9).getTime() + Math.floor(n / 7));

const BIG_CIRCLE_SQL = `
  SET session_replication_role = replica;
  INSERT INTO "Team" ("id", "name", "emoji", "slug", "orgId", "createdAt") VALUES
    ('big', 'Imported', 'inbox', 'imported', '${ORG}', '2026-01-01');
  INSERT INTO "TeamMessageBoardPost"
    ("id", "teamId", "authorId", "title", "content", "createdAt", "updatedAt")
  SELECT id, 'big', 'ana', '{"type":"doc","content":[]}', '{}', '${daysBefore(10).toISOString()}',
    '${daysBefore(10).toISOString()}'
  FROM unnest(ARRAY['big-a', 'big-b', 'big-c']) AS id;
  INSERT INTO "TeamMessageBoardPostComment"
    ("id", "postId", "authorId", "content", "internal", "createdAt", "updatedAt")
  SELECT 'big-a-' || n, 'big-a', 'ana', '{}', false, '${daysBefore(9).toISOString()}',
    '${daysBefore(9).toISOString()}'
  FROM generate_series(1, 3) AS n;
  INSERT INTO "TeamMessageBoardPostComment"
    ("id", "postId", "authorId", "content", "internal", "createdAt", "updatedAt")
  SELECT 'big-b-' || lpad(n::text, 5, '0'), 'big-b', 'ana', '{}', false,
    '${daysBefore(9).toISOString()}'::timestamp(3) + (n / 7) * interval '1 millisecond',
    '${daysBefore(9).toISOString()}'::timestamp(3) + (n / 7) * interval '1 millisecond'
  FROM generate_series(1, ${BIG_REPLIES}) AS n;
  INSERT INTO "TeamMessageBoardPostComment"
    ("id", "postId", "authorId", "content", "internal", "createdAt", "updatedAt")
  SELECT 'big-c-' || n, 'big-c', 'ana', '{}', false, '${daysBefore(9).toISOString()}',
    '${daysBefore(9).toISOString()}'
  FROM generate_series(1, 2) AS n;
  INSERT INTO "fileUploads"
    ("id", "fileName", "mimeType", "fileSize", "memberId", "bucket", "objectUrl", "status",
     "uploadLocation", "locationId", "createdAt", "updatedAt")
  VALUES
    ('upload-tail', 'tail.png', 'image/png', 10, 'ana', 'aphrodite', 'org/files/tail', 'Uploaded',
      'Comment', '${bigReplyId(BIG_REPLIES - 2)}', '${daysBefore(9).toISOString()}',
      '${daysBefore(9).toISOString()}'),
    ('upload-last-post', 'post.png', 'image/png', 10, 'ana', 'aphrodite', 'org/files/post',
      'Uploaded', 'Post', 'big-c', '${daysBefore(9).toISOString()}',
      '${daysBefore(9).toISOString()}');
  SET session_replication_role = origin;
`;

const query = Effect.fn("test.circleChatSurfaces.query")(function* (
  sql: string,
  parameters: ReadonlyArray<unknown>,
) {
  const { pglite } = yield* PgliteTestService;

  yield* Effect.promise(() => pglite.query(sql, [...parameters]));
});

const insertPost = (post: FixturePost) =>
  query(
    `INSERT INTO "TeamMessageBoardPost"
      ("id", "teamId", "authorId", "title", "aiGeneratedTitle", "content", "createdAt",
       "updatedAt", "appStreamId", "promotedAt", "fromChat", "mergedIntoPostId",
       "currentDecisionId")
    VALUES ($1, $2, $3, $4::text::jsonb, $5, '{}', $6::timestamp(3), $6::timestamp(3), $7,
      CASE WHEN $8 THEN $6::timestamp(3) END, $9, $10, $11)`,
    [
      post.id,
      post.teamId,
      post.authorId,
      JSON.stringify(post.title),
      post.aiGeneratedTitle,
      post.createdAt.toISOString(),
      post.appStreamId,
      post.promoted,
      post.fromChat,
      post.mergedIntoPostId,
      post.currentDecisionId,
    ],
  );

const insertEvent = (post: FixturePost) =>
  query(
    `INSERT INTO "TeamMessageBoardEvent" ("id", "teamId", "postId", "sortPath")
    VALUES ($1, $2, $3, $1)`,
    [post.eventId, post.teamId, post.id],
  ).pipe(Effect.when(() => post.eventId !== null));

const insertReply = (reply: (typeof REPLIES)[number]) =>
  query(
    `INSERT INTO "TeamMessageBoardPostComment"
      ("id", "postId", "authorId", "content", "internal", "createdAt", "updatedAt")
    VALUES ($1, $2, $3, '{}', $4, $5::timestamp(3), $5::timestamp(3))`,
    [reply.id, reply.postId, reply.authorId, reply.internal, reply.createdAt.toISOString()],
  );

const insertUpload = (upload: (typeof UPLOADS)[number]) =>
  query(
    `INSERT INTO "fileUploads"
      ("id", "fileName", "mimeType", "fileSize", "memberId", "bucket", "objectUrl", "status",
       "uploadLocation", "locationId", "createdAt", "updatedAt")
    VALUES ($1, $1 || '.png', 'image/png', 10, 'ana', 'aphrodite', 'org/files/' || $1, 'Uploaded',
      $2::"UploadLocation", $3, $4::timestamp(3), $4::timestamp(3))`,
    [upload.id, upload.location, upload.locationId, upload.createdAt.toISOString()],
  );

const seedFixture = Effect.fn("test.circleChatSurfaces.seed")(function* (
  extraPosts: ReadonlyArray<FixturePost>,
) {
  const db = yield* PrismaService;
  const { pglite } = yield* PgliteTestService;

  yield* db.organization.createMany({
    data: [
      { id: ORG, name: "Acme" },
      { id: OTHER_ORG, name: "Globex" },
    ],
  });
  yield* db.user.createMany({
    data: [
      { id: "user-ana", name: "Ana", email: "ana@example.test", emailVerified: true },
      { id: "user-ben", name: "Ben", email: "ben@example.test", emailVerified: true },
    ],
  });
  yield* Effect.promise(() => pglite.exec(FIXTURE_SQL));
  yield* Effect.forEach([...POSTS, ...extraPosts], insertPost, { discard: true });
  yield* Effect.forEach(POSTS, insertEvent, { discard: true });
  yield* Effect.forEach(REPLIES, insertReply, { discard: true });
  yield* Effect.forEach(UPLOADS, insertUpload, { discard: true });
  yield* Effect.promise(() => pglite.exec("SET session_replication_role = origin;"));
});

interface ProcessRequestOptions {
  readonly id: string;
  readonly scope: BackfillScope;
  readonly checkpoint: JsonObject | null;
}

const processRequest = ({
  id,
  scope,
  checkpoint,
}: ProcessRequestOptions): ProcessBackfillOptions => ({
  scope,
  cutoff: CUTOFF,
  parameters: {},
  target: { kind: "circle", id, workspaceIds: [ORG], attributes: {} },
  checkpoint,
  itemId: createId(),
  runId: createId(),
});

interface SettleState {
  readonly outcome: Option.Option<BackfillOutcome>;
  readonly checkpoint: JsonObject | null;
  readonly steps: number;
}

const UNSTARTED: SettleState = { outcome: Option.none(), checkpoint: null, steps: 0 };

const step = ({ id, scope, checkpoint }: ProcessRequestOptions, steps: number) =>
  CircleChatSurfacesBackfill.process(processRequest({ id, scope, checkpoint })).pipe(
    Effect.map(
      (outcome): SettleState =>
        outcome.status === "pending"
          ? { outcome: Option.none(), checkpoint: outcome.checkpoint, steps: steps + 1 }
          : { outcome: Option.some(outcome), checkpoint, steps: steps + 1 },
    ),
  );

const EVERYWHERE: BackfillScope = { kind: "all" };

interface SettleOptions {
  readonly id: string;
  readonly scope?: BackfillScope;
  readonly from?: SettleState;
}

const settle = ({ id, scope = EVERYWHERE, from = UNSTARTED }: SettleOptions) =>
  Effect.iterate(from, {
    while: ({ outcome }) => Option.isNone(outcome),
    body: ({ checkpoint, steps }) => step({ id, scope, checkpoint }, steps),
  });

const BY_ID = Order.mapInput(Order.string, ({ id }: { readonly id: string }) => id);

const readSurfaces = Effect.gen(function* () {
  const db = yield* PrismaService;

  const cards = yield* db.conversationCard.findMany({
    select: {
      id: true,
      teamId: true,
      titleText: true,
      titleSource: true,
      phase: true,
      phaseSource: true,
      lastMessageAt: true,
      phaseChangedAt: true,
      createdAt: true,
    },
  });
  const members = yield* db.conversationMember.findMany({
    select: {
      id: true,
      postId: true,
      memberId: true,
      participant: true,
      messageCount: true,
      lastMessageAt: true,
    },
  });
  const anchors = yield* db.circleStreamEntry.findMany({
    select: { id: true, teamId: true, kind: true, postId: true, createdAt: true },
  });
  const circles = Array.map(
    yield* db.team.findMany({ select: { id: true, ...teamHeadSelect } }),
    (circle) => ({ id: circle.id, latestStreamEntryId: teamHead(circle).latestStreamEntryId }),
  );
  const replies = yield* db.teamMessageBoardPostComment.findMany({
    select: { id: true, teamId: true },
  });
  const uploads = yield* db.fileUpload.findMany({
    select: { id: true, teamId: true, commentId: true },
  });

  return {
    cards: Array.sort(cards, BY_ID),
    members: Array.sort(members, BY_ID),
    anchors: Array.sort(anchors, BY_ID),
    circles: Array.sort(circles, BY_ID),
    replies: Array.sort(replies, BY_ID),
    uploads: Array.sort(uploads, BY_ID),
  };
});

const postById = (id: string) =>
  Option.getOrThrow(Array.findFirst(POSTS, (post) => post.id === id));

const anchorOf = (id: string) => {
  const post = postById(id);

  return {
    id: anchorEntryId(Option.getOrThrow(Option.fromNullable(post.eventId))),
    teamId: post.teamId,
    kind: "conversation",
    postId: post.id,
    createdAt: post.createdAt,
  };
};

interface ExpectedCard {
  readonly id: string;
  readonly phase: string;
  readonly lastMessageAt: Date;
  readonly phaseChangedAt: Date;
}

const expectedCard = ({ id, phase, lastMessageAt, phaseChangedAt }: ExpectedCard) => {
  const post = postById(id);

  return {
    id,
    teamId: post.teamId,
    ...surfaceTitle(post),
    phase,
    phaseSource: "machine",
    lastMessageAt,
    phaseChangedAt,
    createdAt: post.createdAt,
  };
};

const CIRCLE_CARDS = [
  expectedCard({
    id: "active",
    phase: "discussing",
    lastMessageAt: daysBefore(1),
    phaseChangedAt: daysBefore(40),
  }),
  expectedCard({
    id: "decided",
    phase: "decided",
    lastMessageAt: daysBefore(45),
    phaseChangedAt: daysBefore(10),
  }),
  expectedCard({
    id: "emoji",
    phase: "discussing",
    lastMessageAt: daysBefore(2),
    phaseChangedAt: daysBefore(2),
  }),
  expectedCard({
    id: "idle",
    phase: "quiet",
    lastMessageAt: daysBefore(25),
    phaseChangedAt: daysBefore(25),
  }),
  expectedCard({
    id: "machine",
    phase: "quiet",
    lastMessageAt: daysBefore(6),
    phaseChangedAt: daysBefore(6),
  }),
  expectedCard({
    id: "promoted-app",
    phase: "discussing",
    lastMessageAt: daysBefore(4),
    phaseChangedAt: daysBefore(4),
  }),
  expectedCard({
    id: "rich",
    phase: "discussing",
    lastMessageAt: daysBefore(3),
    phaseChangedAt: daysBefore(3),
  }),
  expectedCard({
    id: "rocket",
    phase: "discussing",
    lastMessageAt: daysBefore(2),
    phaseChangedAt: daysBefore(2),
  }),
];

const CIRCLE_MEMBERS = Array.map(
  [
    { postId: "active", memberId: "ana", messageCount: 2, lastMessageAt: daysBefore(1) },
    { postId: "active", memberId: "ben", messageCount: 1, lastMessageAt: daysBefore(30) },
    { postId: "decided", memberId: "ana", messageCount: 1, lastMessageAt: daysBefore(45) },
    { postId: "idle", memberId: "ben", messageCount: 1, lastMessageAt: daysBefore(25) },
    { postId: "rich", memberId: "ben", messageCount: 1, lastMessageAt: daysBefore(3) },
  ],
  (member) => ({
    id: conversationMemberId(member.postId, member.memberId),
    participant: true,
    ...member,
  }),
);

const CIRCLE_ANCHORS = Array.sort(
  Array.map(["active", "decided", "idle", "promoted-app", "rich"], anchorOf),
  BY_ID,
);

const testLayer = () => createAllDbsLayer({ seed: false });

describe("CircleChatSurfacesBackfill", () => {
  it.effect(
    "writes the cards, participants, anchors and circle stamps the app writes at runtime",
    () =>
      Effect.gen(function* () {
        yield* seedFixture([]);

        const circle = yield* settle({ id: "circle" });
        const surfaces = yield* readSurfaces;

        expect(circle.outcome).toEqual(
          Option.some({
            status: "succeeded",
            metrics: { comments: 5, uploads: 2, cards: 8, members: 5, anchors: 5 },
          }),
        );
        expect(surfaces.cards).toEqual(CIRCLE_CARDS);
        expect(
          Array.map(surfaces.cards, ({ id, titleText, titleSource }) => ({
            id,
            titleText,
            titleSource,
          })),
        ).toEqual([
          { id: "active", titleText: "Launch plan", titleSource: "person" },
          { id: "decided", titleText: "Pricing decision", titleSource: "person" },
          { id: "emoji", titleText: ":reintersect_party: Launch day", titleSource: "person" },
          { id: "idle", titleText: "", titleSource: "machine" },
          { id: "machine", titleText: "Pricing page", titleSource: "machine" },
          { id: "promoted-app", titleText: "Deploy failed", titleSource: "person" },
          {
            id: "rich",
            titleText: "Ship @Ana the launch plan this week @ben signs off",
            titleSource: "person",
          },
          { id: "rocket", ...surfaceTitle(postById("rocket")) },
        ]);
        expect(surfaces.members).toEqual(CIRCLE_MEMBERS);
        expect(surfaces.anchors).toEqual(CIRCLE_ANCHORS);
        expect(surfaces.circles).toContainEqual({
          id: "circle",
          latestStreamEntryId: Array.reduce(CIRCLE_ANCHORS, "", (latest, { id }) =>
            Order.max(Order.string)(latest, id),
          ),
        });
        expect(surfaces.replies).toEqual([
          { id: "active-agent", teamId: "circle" },
          { id: "active-ana", teamId: "circle" },
          { id: "active-ben", teamId: "circle" },
          { id: "decided-ana", teamId: "circle" },
          { id: "foreign-agent", teamId: null },
          { id: "idle-ben", teamId: "circle" },
          { id: "later-ben", teamId: null },
        ]);
        expect(surfaces.uploads).toEqual([
          { id: "upload-foreign", teamId: null, commentId: null },
          { id: "upload-late", teamId: null, commentId: null },
          { id: "upload-post", teamId: "circle", commentId: null },
          { id: "upload-reply", teamId: "circle", commentId: "active-ben" },
        ]);

        const rerun = yield* settle({ id: "circle" });

        expect(rerun.outcome).toEqual(
          Option.some({ status: "skipped", reason: "nothing_to_write" }),
        );
        expect(yield* readSurfaces).toEqual(surfaces);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "anchors a circle connected to a Slack channel and one shared with another workspace",
    () =>
      Effect.gen(function* () {
        yield* seedFixture([]);

        const connected = yield* settle({ id: "connected" });
        const mirrored = yield* settle({ id: "mirrored" });
        const surfaces = yield* readSurfaces;

        expect(connected.outcome).toEqual(
          Option.some({
            status: "succeeded",
            metrics: { comments: 0, uploads: 0, cards: 1, members: 0, anchors: 1 },
          }),
        );
        expect(mirrored.outcome).toEqual(
          Option.some({
            status: "succeeded",
            metrics: { comments: 0, uploads: 0, cards: 1, members: 1, anchors: 1 },
          }),
        );
        expect(Array.map(surfaces.cards, ({ id }) => id)).toEqual(["elsewhere", "shared"]);
        expect(surfaces.anchors).toEqual([anchorOf("elsewhere"), anchorOf("shared")]);
        expect(surfaces.circles).toContainEqual({
          id: "connected",
          latestStreamEntryId: anchorOf("elsewhere").id,
        });
        expect(surfaces.circles).toContainEqual({
          id: "mirrored",
          latestStreamEntryId: anchorOf("shared").id,
        });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "anchors the guest's side of a circle shared with another workspace the same way",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixture([]);
        yield* db.teamConnectionPeer.update({
          where: { id: "mirrored-own" },
          data: { role: "peer" },
        });
        yield* db.teamConnectionPeer.update({
          where: { id: "mirrored-peer" },
          data: { role: "host" },
        });

        const mirrored = yield* settle({ id: "mirrored" });

        expect(mirrored.outcome).toEqual(
          Option.some({
            status: "succeeded",
            metrics: { comments: 0, uploads: 0, cards: 1, members: 1, anchors: 1 },
          }),
        );
        expect((yield* readSurfaces).anchors).toEqual([anchorOf("shared")]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "goes Quiet after the same idle time as the runtime sweep",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const idleFor = Duration.toMillis(QUIET_AFTER);

        yield* seedFixture([
          fixturePost("just-quiet", { createdAt: new Date(CUTOFF.getTime() - idleFor - 1) }),
          fixturePost("still-open", { createdAt: new Date(CUTOFF.getTime() - idleFor) }),
        ]);
        yield* settle({ id: "circle" });
        const cards = yield* db.conversationCard.findMany({
          where: { id: { in: ["just-quiet", "still-open"] } },
          select: { id: true, phase: true, phaseChangedAt: true },
          orderBy: { id: "asc" },
        });

        expect(cards).toEqual([
          {
            id: "just-quiet",
            phase: "quiet",
            phaseChangedAt: new Date(CUTOFF.getTime() - idleFor - 1),
          },
          {
            id: "still-open",
            phase: "discussing",
            phaseChangedAt: new Date(CUTOFF.getTime() - idleFor),
          },
        ]);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "discovers the circles in scope and leaves everything else alone",
    () =>
      Effect.gen(function* () {
        yield* seedFixture([]);

        const discover = (scope: BackfillScope) =>
          CircleChatSurfacesBackfill.discover({
            scope,
            cutoff: CUTOFF,
            cursor: null,
            parameters: {},
          });
        const everywhere = yield* discover(EVERYWHERE);
        const workspace = yield* discover({ kind: "workspaces", workspaceIds: [ORG] });
        const outside = yield* settle({
          id: "outside",
          scope: { kind: "workspaces", workspaceIds: [ORG] },
        });
        const newer = yield* settle({ id: "newer" });
        const surfaces = yield* readSurfaces;

        expect(everywhere.nextCursor).toBeNull();
        expect(Array.map(everywhere.items, ({ id }) => id)).toEqual([
          "bulk",
          "circle",
          "connected",
          "empty",
          "mirrored",
          "outside",
        ]);
        expect(Array.map(workspace.items, ({ id }) => id)).toEqual([
          "bulk",
          "circle",
          "connected",
          "empty",
          "mirrored",
        ]);
        expect(workspace.items).toContainEqual({
          kind: "circle",
          id: "circle",
          workspaceIds: [ORG],
          attributes: { conversations: 8 },
        });
        expect(workspace.items).toContainEqual({
          kind: "circle",
          id: "empty",
          workspaceIds: [ORG],
          attributes: { conversations: 0, skipReason: "no_conversations" },
        });
        expect(outside.outcome).toEqual(
          Option.some({ status: "skipped", reason: "missing_or_out_of_scope" }),
        );
        expect(newer.outcome).toEqual(
          Option.some({ status: "skipped", reason: "missing_or_out_of_scope" }),
        );
        expect(surfaces.cards).toEqual([]);
        expect(surfaces.anchors).toEqual([]);
        expect(Array.filter(surfaces.replies, ({ teamId }) => teamId !== null)).toEqual([]);

        yield* settle({ id: "circle" });
        const backfilled = yield* readSurfaces;

        expect(Array.map(backfilled.cards, ({ id }) => id)).not.toContain("later");
        expect(backfilled.replies).toContainEqual({ id: "later-ben", teamId: null });
        expect(backfilled.uploads).toContainEqual({
          id: "upload-late",
          teamId: null,
          commentId: null,
        });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "resumes a paused circle from its checkpoint and converges with what the app wrote meanwhile",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedFixture([]);

        const stamped = yield* step({ id: "bulk", scope: EVERYWHERE, checkpoint: null }, 0);
        const paused = yield* step(
          { id: "bulk", scope: EVERYWHERE, checkpoint: stamped.checkpoint },
          stamped.steps,
        );
        const halfway = yield* db.conversationCard.count({ where: { teamId: "bulk" } });

        yield* writeConversationSurface({
          postId: "bulk-100",
          title: { titleText: "Renamed meanwhile", titleSource: "person" },
          feedEventId: Option.none(),
          engaged: true,
        });
        const resumed = yield* settle({ id: "bulk", from: paused });
        const cards = yield* db.conversationCard.findMany({
          where: { teamId: "bulk" },
          select: { id: true, titleText: true },
          orderBy: { id: "asc" },
        });

        expect(paused.outcome).toEqual(Option.none());
        expect(paused.checkpoint).toMatchObject({ after: "bulk-050", cards: 50, members: 50 });
        expect(halfway).toBe(50);
        expect(resumed.steps).toBe(4);
        expect(resumed.outcome).toEqual(
          Option.some({
            status: "succeeded",
            metrics: { comments: 0, uploads: 0, cards: 119, members: 119, anchors: 0 },
          }),
        );
        expect(cards).toHaveLength(120);
        expect(cards).toContainEqual({ id: "bulk-100", titleText: "Renamed meanwhile" });
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "stamps a circle larger than one batch across checkpoints without skipping or repeating a reply",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const { pglite } = yield* PgliteTestService;

        yield* seedFixture([]);
        yield* Effect.promise(() => pglite.exec(BIG_CIRCLE_SQL));

        const first = yield* step({ id: "big", scope: EVERYWHERE, checkpoint: null }, 0);
        const halfway = yield* db.teamMessageBoardPostComment.count({ where: { teamId: "big" } });
        const resumed = yield* settle({ id: "big", from: first });
        const unstamped = yield* db.teamMessageBoardPostComment.count({
          where: { post: { teamId: "big" }, teamId: null },
        });
        const stamped = yield* db.teamMessageBoardPostComment.count({ where: { teamId: "big" } });
        const uploads = yield* db.fileUpload.findMany({
          where: { id: { in: ["upload-tail", "upload-last-post"] } },
          select: { id: true, teamId: true, commentId: true },
          orderBy: { id: "asc" },
        });

        expect(first.outcome).toEqual(Option.none());
        expect(first.checkpoint).toEqual({
          phase: "stamp",
          after: "big-a",
          reply: {
            postId: "big-b",
            createdAt: bigReplyAt(STAMP_REPLIES_PER_STEP - 3).getTime(),
            id: bigReplyId(STAMP_REPLIES_PER_STEP - 3),
          },
          comments: STAMP_REPLIES_PER_STEP,
          uploads: 0,
          cards: 0,
          members: 0,
          anchors: 0,
        });
        expect(halfway).toBe(STAMP_REPLIES_PER_STEP);
        expect(resumed.steps).toBe(4);
        expect(resumed.outcome).toEqual(
          Option.some({
            status: "succeeded",
            metrics: {
              comments: BIG_REPLIES + 5,
              uploads: 2,
              cards: 3,
              members: 3,
              anchors: 0,
            },
          }),
        );
        expect(unstamped).toBe(0);
        expect(stamped).toBe(BIG_REPLIES + 5);
        expect(uploads).toEqual([
          { id: "upload-last-post", teamId: "big", commentId: null },
          { id: "upload-tail", teamId: "big", commentId: bigReplyId(BIG_REPLIES - 2) },
        ]);

        const rerun = yield* settle({ id: "big" });

        expect(rerun.outcome).toEqual(
          Option.some({ status: "skipped", reason: "nothing_to_write" }),
        );
        expect(yield* db.teamMessageBoardPostComment.count({ where: { teamId: "big" } })).toBe(
          BIG_REPLIES + 5,
        );
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );

  it.effect(
    "converges when replies arrive between steps, in the post being paged and in a later one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const { pglite } = yield* PgliteTestService;

        yield* seedFixture([]);
        yield* Effect.promise(() => pglite.exec(BIG_CIRCLE_SQL));

        const first = yield* step({ id: "big", scope: EVERYWHERE, checkpoint: null }, 0);

        yield* Effect.promise(() =>
          pglite.exec(`
            SET session_replication_role = replica;
            INSERT INTO "TeamMessageBoardPostComment"
              ("id", "postId", "authorId", "content", "internal", "createdAt", "updatedAt")
            VALUES
              ('late-b', 'big-b', 'ben', '{}', false, '${daysBefore(1).toISOString()}',
                '${daysBefore(1).toISOString()}'),
              ('late-c', 'big-c', 'ben', '{}', false, '${daysBefore(1).toISOString()}',
                '${daysBefore(1).toISOString()}');
            SET session_replication_role = origin;
          `),
        );
        const resumed = yield* settle({ id: "big", from: first });
        const late = yield* db.teamMessageBoardPostComment.findMany({
          where: { id: { in: ["late-b", "late-c"] } },
          select: { id: true, teamId: true },
          orderBy: { id: "asc" },
        });
        const participants = yield* db.conversationMember.findMany({
          where: { teamId: "big", memberId: "ben" },
          select: { postId: true, messageCount: true, lastMessageAt: true },
          orderBy: { postId: "asc" },
        });

        expect(resumed.steps).toBe(4);
        expect(resumed.outcome).toEqual(
          Option.some({
            status: "succeeded",
            metrics: {
              comments: BIG_REPLIES + 7,
              uploads: 2,
              cards: 3,
              members: 5,
              anchors: 0,
            },
          }),
        );
        expect(late).toEqual([
          { id: "late-b", teamId: "big" },
          { id: "late-c", teamId: "big" },
        ]);
        expect(participants).toEqual([
          { postId: "big-b", messageCount: 1, lastMessageAt: daysBefore(1) },
          { postId: "big-c", messageCount: 1, lastMessageAt: daysBefore(1) },
        ]);
        expect(
          yield* db.teamMessageBoardPostComment.count({
            where: { post: { teamId: "big" }, teamId: null },
          }),
        ).toBe(0);
      }).pipe(Effect.provide(testLayer())),
    { timeout: 120_000 },
  );
});
