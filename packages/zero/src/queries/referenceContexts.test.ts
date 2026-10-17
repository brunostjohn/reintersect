import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  DECISION_DEMO_POST_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, queryJoins, runZQL } from "#__test__/index";
import {
  REFERENCE_CONTEXTS_PER_POST_MAX,
  referenceContextQueries,
} from "#queries/referenceContexts";

const ctx = {
  memberId: BRUNO_MEMBER_ID,
  userId: BRUNO_USER_ID,
  orgId: REINTERSECT_ORG_ID,
};

const WEB_REF = "web:https://example.com/launch-notes";

const seedResource = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: WEB_REF,
      url: "https://example.com/launch-notes",
      title: "Launch notes",
      description: "",
      state: "ready",
      details: { _tag: "web" },
    },
  });
});

interface SeedContextOptions {
  postId: string;
  hostKey: string;
  status?: "pending" | "ready" | "skipped" | "failed";
  updatedAt: Date;
}

const seedContext = ({ hostKey, postId, status = "ready", updatedAt }: SeedContextOptions) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.referenceContext.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId,
        hostKey,
        provider: "Web",
        externalRef: WEB_REF,
        status,
        line: status === "ready" ? `Why ${hostKey} matters` : null,
        updatedAt,
      },
    });
  });

const at = (minute: number) => new Date(Date.UTC(2026, 8, 20, 12, minute));

const forPost = (postId: string) =>
  runZQL(referenceContextQueries.forPost.fn({ args: { postId }, ctx }));

describe("referenceContexts.forPost", () => {
  it.effect(
    "returns the ready lines of a post newest first, capped, through a post leg pinned by its id",
    () =>
      Effect.gen(function* () {
        yield* seedResource;
        yield* Effect.forEach(
          Array.from({ length: 10 }, (_, index) => index),
          (index) =>
            seedContext({
              postId: DECISION_DEMO_POST_ID,
              hostKey: `reply-${index}`,
              updatedAt: at(index),
            }),
          { discard: true },
        );
        yield* seedContext({
          postId: DECISION_DEMO_POST_ID,
          hostKey: "pending-host",
          status: "pending",
          updatedAt: at(30),
        });
        yield* seedContext({
          postId: DECISION_DEMO_POST_ID,
          hostKey: "skipped-host",
          status: "skipped",
          updatedAt: at(31),
        });
        yield* seedContext({
          postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
          hostKey: "other-post",
          updatedAt: at(40),
        });

        const rows = yield* forPost(DECISION_DEMO_POST_ID);

        expect(rows).toHaveLength(REFERENCE_CONTEXTS_PER_POST_MAX);
        expect(rows.map(({ hostKey }) => hostKey)).toStrictEqual(
          Array.from(
            { length: REFERENCE_CONTEXTS_PER_POST_MAX },
            (_, index) => `reply-${9 - index}`,
          ),
        );
        expect(
          rows.every(
            ({ status, postId }) => status === "ready" && postId === DECISION_DEMO_POST_ID,
          ),
        ).toBe(true);
        expect(
          (yield* forPost(ALL_HANDS_LAUNCH_RETRO_POST_ID)).map(({ hostKey }) => hostKey),
        ).toStrictEqual(["other-post"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "gives nothing for a post in a circle the member cannot open",
    () =>
      Effect.gen(function* () {
        yield* seedResource;
        yield* seedContext({
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          hostKey: "private-post",
          updatedAt: at(0),
        });

        expect(yield* forPost(FABIA_ONLY_MENTION_VISUAL_POST_ID)).toStrictEqual([]);
        expect(yield* forPost("missing-post")).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

interface SeedMessageOptions {
  readonly id: string;
  readonly postId: string | null;
  readonly teamId: string | null;
}

const seedMessage = ({ id, postId, teamId }: SeedMessageOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.teamMessageBoardPostComment.create({
      data: {
        id,
        postId,
        teamId,
        authorId: BRUNO_MEMBER_ID,
        content: { type: "doc", content: [{ type: "paragraph" }] },
      },
    }),
  );

interface SeedMessageContextOptions {
  readonly messageId: string;
  readonly postId: string | null;
  readonly status?: "pending" | "ready" | "skipped" | "failed";
}

const seedMessageContext = ({ messageId, postId, status = "ready" }: SeedMessageContextOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.referenceContext.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        postId,
        commentId: messageId,
        hostKey: messageId,
        provider: "Web",
        externalRef: WEB_REF,
        status,
        line: status === "ready" ? `Why ${messageId} matters` : null,
      },
    }),
  );

const forMessage = (messageId: string) =>
  runZQL(referenceContextQueries.forMessage.fn({ args: { messageId }, ctx }));

const privateTeamId = Effect.flatMap(PrismaService, (db) =>
  db.teamMessageBoardPost
    .findUniqueOrThrow({
      where: { id: FABIA_ONLY_MENTION_VISUAL_POST_ID },
      select: { teamId: true },
    })
    .pipe(Effect.map(({ teamId }) => teamId)),
);

describe("referenceContexts.forMessage", () => {
  it.effect(
    "returns an unfiled chat message's ready line through its circle and no other message's",
    () =>
      Effect.gen(function* () {
        yield* seedResource;
        yield* seedMessage({ id: "chat-message", postId: null, teamId: ALL_HANDS_TEAM_ID });
        yield* seedMessage({ id: "chat-pending", postId: null, teamId: ALL_HANDS_TEAM_ID });
        yield* seedMessage({ id: "chat-neighbour", postId: null, teamId: ALL_HANDS_TEAM_ID });
        yield* seedMessageContext({ messageId: "chat-message", postId: null });
        yield* seedMessageContext({ messageId: "chat-pending", postId: null, status: "pending" });
        yield* seedMessageContext({ messageId: "chat-neighbour", postId: null });

        const rows = yield* forMessage("chat-message");

        expect(
          rows.map(({ commentId, postId, status }) => ({ commentId, postId, status })),
        ).toEqual([{ commentId: "chat-message", postId: null, status: "ready" }]);
        expect(yield* forMessage("chat-pending")).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns a filed reply's line through its conversation when the reply has no circle of its own",
    () =>
      Effect.gen(function* () {
        yield* seedResource;
        yield* seedMessage({ id: "legacy-reply", postId: DECISION_DEMO_POST_ID, teamId: null });
        yield* seedMessageContext({ messageId: "legacy-reply", postId: DECISION_DEMO_POST_ID });

        expect((yield* forMessage("legacy-reply")).map(({ commentId }) => commentId)).toEqual([
          "legacy-reply",
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "gives nothing for a message in a circle the member cannot open",
    () =>
      Effect.gen(function* () {
        const teamId = yield* privateTeamId;

        yield* seedResource;
        yield* seedMessage({ id: "private-chat", postId: null, teamId });
        yield* seedMessage({
          id: "private-reply",
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
          teamId: null,
        });
        yield* seedMessageContext({ messageId: "private-chat", postId: null });
        yield* seedMessageContext({
          messageId: "private-reply",
          postId: FABIA_ONLY_MENTION_VISUAL_POST_ID,
        });

        expect(yield* forMessage("private-chat")).toStrictEqual([]);
        expect(yield* forMessage("private-reply")).toStrictEqual([]);
        expect(yield* forMessage("missing-message")).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.queries] referenceContexts.forMessage plan", () => {
  it("drives the message's circle and post access from the pinned comment", () => {
    const joins = queryJoins(
      referenceContextQueries.forMessage.fn({ args: { messageId: "comment-1" }, ctx }),
    );
    const planned = joins.filter(({ flip, scalar }) => flip === undefined && scalar !== true);

    expect(planned).toEqual([]);
    expect(joins.map(({ path }) => path)).toEqual(
      expect.arrayContaining([
        "referenceContext>comment",
        "referenceContext>comment>team>teamMembers",
        "referenceContext>comment>post>team>teamMembers",
      ]),
    );
  });
});
