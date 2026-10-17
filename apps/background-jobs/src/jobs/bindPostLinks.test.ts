import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_LAUNCH_RETRO_POST_ID,
  DECISION_DEMO_POST_ID,
  FABIA_ONLY_MENTION_VISUAL_POST_ID,
  PrismaService,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { MeilisearchTest, MeilisearchTestLayer } from "@reintersect/effect/test";
import { appUrl } from "@reintersect/effect/utils";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  createAllDbsLayer,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { ConfigProvider, Effect, Layer, Option } from "effect";
import { vi } from "vitest";
import { BindPostLinks } from "#jobs/bindPostLinks";
import { AiGenerationTestLayer } from "#testFixtures/aiGeneration";

const POST_ID = "bind-links-post";

const REPLY_ID = "bind-links-reply";

const SANDBOX_TEAM_ID = "bind-links-sandbox-team";

const SANDBOX_POST_ID = "bind-links-sandbox-post";

const flags = vi.hoisted(() => ({ extras: true }));

const judge = vi.hoisted(() => ({
  calls: 0,
  judged: [] as ReadonlyArray<{ postId: string; reason: string; score: number }>,
  seen: [] as ReadonlyArray<string>,
}));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectRuntime } = await import("effect");

  return { memoryExtrasOn: () => EffectRuntime.succeed(flags.extras) };
});

vi.mock("#memory/postLinkJudge", async (importOriginal) => {
  const original = await importOriginal<typeof import("#memory/postLinkJudge")>();
  const { Effect: EffectRuntime, Option: OptionRuntime } = await import("effect");

  return {
    ...original,
    judgePostLinks: ({ candidates }: { candidates: ReadonlyArray<{ postId: string }> }) => {
      judge.calls += 1;
      judge.seen = candidates.map(({ postId }) => postId);

      return EffectRuntime.succeed(OptionRuntime.some(judge.judged));
    },
  };
});

const DISMISSED_AT = new Date("2026-09-21T09:00:00.000Z");

const memoryProcessing = (enabled: boolean) =>
  ConfigProvider.fromMap(new Map([["AGENT_MEMORY_PROCESSING_ENABLED", String(enabled)]])).pipe(
    ConfigProvider.orElse(() => ConfigProvider.fromEnv()),
  );

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  MeilisearchTestLayer,
  AiGenerationTestLayer,
  Layer.setConfigProvider(memoryProcessing(true)),
);

const permalink = (postId: string, teamSlug: string) =>
  getConversationPermalink({ origin: appUrl, postId, teamSlug });

const paragraph = (...nodes: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content: [...nodes] }],
});

const plain = (text: string): JSONContent => ({ type: "text", text });

const linked = (href: string): JSONContent => ({
  type: "text",
  text: href,
  marks: [{ type: "link", attrs: { href } }],
});

const mentioned = (postId: string): JSONContent => ({
  type: "mention",
  attrs: { itemType: "post", id: postId, text: "a conversation", emoji: null, contextLabel: null },
});

const seedPost = Effect.fn("test.seedPost")(function* (content: JSONContent) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost.create({
    data: {
      id: POST_ID,
      teamId: ALL_HANDS_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: paragraph(plain("Where did we land on the digest window?")),
      content,
    },
  });
});

const seedReply = Effect.fn("test.seedReply")(function* (content: JSONContent) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPostComment.create({
    data: { id: REPLY_ID, postId: POST_ID, authorId: BRUNO_MEMBER_ID, content },
  });
});

const seedOtherWorkspacePost = Effect.fn("test.seedOtherWorkspacePost")(function* () {
  const db = yield* PrismaService;

  const author = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId: BRUNO_USER_ID },
    select: { id: true },
  });

  yield* db.team.create({
    data: {
      id: SANDBOX_TEAM_ID,
      orgId: SANDBOX_ORG_ID,
      name: "Sandbox",
      slug: "sandbox",
      emoji: "🧪",
      head: { create: { createdAt: new Date() } },
    },
  });
  yield* db.teamMessageBoardPost.create({
    data: {
      id: SANDBOX_POST_ID,
      teamId: SANDBOX_TEAM_ID,
      authorId: author.id,
      title: paragraph(plain("Another workspace")),
      content: paragraph(plain("Another workspace")),
    },
  });
});

interface SeedMemoryOptions {
  readonly entities: ReadonlyArray<string>;
  readonly id: string;
  readonly postIds: ReadonlyArray<string>;
}

const seedMemory = Effect.fn("test.seedMemory")(function* ({
  entities,
  id,
  postIds,
}: SeedMemoryOptions) {
  const db = yield* PrismaService;

  const scopeKey = `circle:${ALL_HANDS_TEAM_ID}`;

  yield* db.agentMemory.create({
    data: {
      id,
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "circle",
      scopeKey,
      teamId: ALL_HANDS_TEAM_ID,
      kind: "decision",
      text: `A decision recorded as ${id}`,
      contentHash: id,
      provenance: {
        create: postIds.map((postId) => ({
          sourceKind: "post" as const,
          sourceKey: `post:${postId}`,
          observedAt: new Date("2026-06-20T11:40:00.000Z"),
          postId,
        })),
      },
      entities: {
        create: entities.map((name) => ({
          organizationId: REINTERSECT_ORG_ID,
          scopeKey,
          name,
          normalizedName: name,
          type: "project" as const,
        })),
      },
    },
  });
});

const boundLinks = Effect.fn("test.boundLinks")(function* () {
  const db = yield* PrismaService;

  return yield* db.postLink.findMany({
    where: { fromPostId: POST_ID, kind: "mention" },
    select: { organizationId: true, toPostId: true, source: true },
    orderBy: { toPostId: "asc" },
  });
});

const allLinks = Effect.fn("test.allLinks")(function* () {
  const db = yield* PrismaService;

  return yield* db.postLink.findMany({
    where: { fromPostId: POST_ID },
    select: { kind: true, toPostId: true, dismissedAt: true },
    orderBy: [{ kind: "asc" }, { toPostId: "asc" }],
  });
});

const derivedLinks = Effect.fn("test.derivedLinks")(function* () {
  const db = yield* PrismaService;

  return yield* db.postLink.findMany({
    where: { fromPostId: POST_ID, kind: { not: "mention" } },
    select: { kind: true, toPostId: true, reason: true, score: true },
    orderBy: { toPostId: "asc" },
  });
});

describe("BindPostLinks", () => {
  it.effect(
    "links the posts the author can open and leaves the private circle alone",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedPost(
          paragraph(
            plain("Following on from "),
            linked(permalink(ALL_HANDS_LAUNCH_RETRO_POST_ID, "all-hands")),
            plain(" and "),
            linked(permalink(FABIA_ONLY_MENTION_VISUAL_POST_ID, "fabia-only")),
            plain(" but not "),
            linked(permalink(POST_ID, "all-hands")),
            plain(" or "),
            linked("https://example.com/circles/all-hands/conversation/elsewhere"),
          ),
        );
        yield* seedReply(paragraph(linked(permalink(DECISION_DEMO_POST_ID, "all-hands"))));

        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: DECISION_DEMO_POST_ID,
            source: "reply",
          },
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "links a conversation picked from the mention picker with no link mark",
    () =>
      Effect.gen(function* () {
        flags.extras = false;

        yield* seedPost(paragraph(plain("Following on from "), mentioned(DECISION_DEMO_POST_ID)));

        yield* BindPostLinks.run({ postId: POST_ID, derived: false }, Option.none());

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: DECISION_DEMO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "ignores posts in another workspace and identifiers that no longer exist",
    () =>
      Effect.gen(function* () {
        flags.extras = true;

        yield* seedOtherWorkspacePost();
        yield* seedPost(
          paragraph(
            linked(permalink(SANDBOX_POST_ID, "sandbox")),
            plain(" and "),
            linked(permalink("deleted-post", "all-hands")),
          ),
        );

        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* boundLinks()).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "drops the links an edit removed and records the new source of the ones that stay",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;

        yield* seedPost(paragraph(linked(permalink(ALL_HANDS_LAUNCH_RETRO_POST_ID, "all-hands"))));
        yield* seedReply(paragraph(linked(permalink(DECISION_DEMO_POST_ID, "all-hands"))));
        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());
        yield* db.teamMessageBoardPostComment.delete({ where: { id: REPLY_ID } });
        yield* db.teamMessageBoardPost.update({
          where: { id: POST_ID },
          data: { content: paragraph(linked(permalink(DECISION_DEMO_POST_ID, "all-hands"))) },
        });

        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: DECISION_DEMO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps the mention pass and skips the derived pass while the extras are turned off",
    () =>
      Effect.gen(function* () {
        flags.extras = false;
        judge.judged = [];

        yield* seedPost(paragraph(linked(permalink(ALL_HANDS_LAUNCH_RETRO_POST_ID, "all-hands"))));
        yield* seedMemory({
          entities: [],
          id: "bind-links-memory-off",
          postIds: [POST_ID, DECISION_DEMO_POST_ID],
        });

        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            source: "post",
          },
        ]);
        expect(yield* derivedLinks()).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("BindPostLinks derived links", () => {
  it.effect(
    "writes a memory link for a post that shares a memory and replaces it on a rerun",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        flags.extras = true;
        judge.judged = [];

        yield* seedPost(paragraph(plain("How long should the digest window be?")));
        yield* seedMemory({
          entities: [],
          id: "bind-links-shared-memory",
          postIds: [POST_ID, DECISION_DEMO_POST_ID],
        });
        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* derivedLinks()).toEqual([
          {
            kind: "memory",
            toPostId: DECISION_DEMO_POST_ID,
            reason: "Shares 1 memory",
            score: 0.6,
          },
        ]);

        yield* db.agentMemoryProvenance.deleteMany({
          where: { memoryId: "bind-links-shared-memory", postId: DECISION_DEMO_POST_ID },
        });
        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* derivedLinks()).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "rejects an entity overlap of two and keeps one of three",
    () =>
      Effect.gen(function* () {
        flags.extras = true;
        judge.judged = [];

        yield* seedPost(paragraph(plain("How long should the digest window be?")));
        yield* seedMemory({
          entities: ["klipy", "billing"],
          id: "bind-links-source-thin",
          postIds: [POST_ID],
        });
        yield* seedMemory({
          entities: ["klipy", "billing"],
          id: "bind-links-thin-overlap",
          postIds: [DECISION_DEMO_POST_ID],
        });
        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* derivedLinks()).toEqual([]);

        yield* seedMemory({
          entities: ["invoices", "dunning", "proration"],
          id: "bind-links-source-wide",
          postIds: [POST_ID],
        });
        yield* seedMemory({
          entities: ["invoices", "dunning", "proration"],
          id: "bind-links-real-overlap",
          postIds: [ALL_HANDS_LAUNCH_RETRO_POST_ID],
        });
        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        const links = yield* derivedLinks();

        expect(links).toHaveLength(1);
        expect(links[0]).toMatchObject({
          kind: "memory",
          toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
        });
        expect(links[0]?.reason).toBe("Also mentions dunning, invoices and proration");
        expect(links[0]?.score ?? 0).toBeGreaterThan(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes the judged similarity survivors and leaves the mention rows alone",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flags.extras = true;
        judge.judged = [
          {
            postId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            reason: "Both close out the same launch checklist.",
            score: 0.72,
          },
        ];

        yield* meilisearch.setSearchResponses([
          [{ id: ALL_HANDS_LAUNCH_RETRO_POST_ID, _rankingScore: 0.72 }],
        ]);
        yield* seedPost(paragraph(linked(permalink(DECISION_DEMO_POST_ID, "all-hands"))));
        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(judge.seen).toEqual([ALL_HANDS_LAUNCH_RETRO_POST_ID]);
        expect(yield* derivedLinks()).toEqual([
          {
            kind: "similar",
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            reason: "Both close out the same launch checklist.",
            score: 0.72,
          },
        ]);
        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: DECISION_DEMO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "writes no similarity rows when the judge keeps nothing",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flags.extras = true;
        judge.judged = [];

        yield* meilisearch.setSearchResponses([
          [{ id: ALL_HANDS_LAUNCH_RETRO_POST_ID, _rankingScore: 0.72 }],
        ]);
        yield* seedPost(paragraph(plain("How long should the digest window be?")));
        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* derivedLinks()).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "keeps a dismissed link dismissed and never re-adds it",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        flags.extras = true;
        judge.judged = [];

        yield* meilisearch.setSearchResponses([]);
        yield* seedPost(paragraph(linked(permalink(DECISION_DEMO_POST_ID, "all-hands"))));
        yield* seedMemory({
          entities: [],
          id: "bind-links-dismissed-memory",
          postIds: [POST_ID, ALL_HANDS_LAUNCH_RETRO_POST_ID],
        });
        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());
        yield* db.postLink.updateMany({
          where: { fromPostId: POST_ID },
          data: { dismissedAt: DISMISSED_AT, dismissedById: BRUNO_MEMBER_ID },
        });

        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* allLinks()).toEqual([
          { kind: "mention", toPostId: DECISION_DEMO_POST_ID, dismissedAt: DISMISSED_AT },
          { kind: "memory", toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID, dismissedAt: DISMISSED_AT },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "binds the mentions without the derived pass when the run is not a derived one",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flags.extras = true;
        judge.judged = [];
        judge.calls = 0;

        yield* meilisearch.setSearchResponses([
          [{ id: ALL_HANDS_LAUNCH_RETRO_POST_ID, _rankingScore: 0.72 }],
        ]);
        yield* seedPost(paragraph(linked(permalink(DECISION_DEMO_POST_ID, "all-hands"))));
        yield* seedMemory({
          entities: [],
          id: "bind-links-not-derived",
          postIds: [POST_ID, ALL_HANDS_LAUNCH_RETRO_POST_ID],
        });

        yield* BindPostLinks.run({ postId: POST_ID, derived: false }, Option.none());

        expect(judge.calls).toBe(0);
        expect(yield* derivedLinks()).toEqual([]);
        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: DECISION_DEMO_POST_ID,
            source: "post",
          },
        ]);

        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none());

        expect(yield* derivedLinks()).toEqual([
          {
            kind: "memory",
            toPostId: ALL_HANDS_LAUNCH_RETRO_POST_ID,
            reason: "Shares 1 memory",
            score: 0.6,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "binds the mentions and skips the derived pass while agent memory processing is off",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        flags.extras = true;
        judge.judged = [];
        judge.calls = 0;

        yield* meilisearch.setSearchResponses([
          [{ id: ALL_HANDS_LAUNCH_RETRO_POST_ID, _rankingScore: 0.72 }],
        ]);
        yield* seedPost(paragraph(linked(permalink(DECISION_DEMO_POST_ID, "all-hands"))));
        yield* seedMemory({
          entities: [],
          id: "bind-links-processing-off",
          postIds: [POST_ID, ALL_HANDS_LAUNCH_RETRO_POST_ID],
        });

        yield* BindPostLinks.run({ postId: POST_ID, derived: true }, Option.none()).pipe(
          Effect.withConfigProvider(memoryProcessing(false)),
        );

        expect(judge.calls).toBe(0);
        expect(yield* derivedLinks()).toEqual([]);
        expect(yield* boundLinks()).toEqual([
          {
            organizationId: REINTERSECT_ORG_ID,
            toPostId: DECISION_DEMO_POST_ID,
            source: "post",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
