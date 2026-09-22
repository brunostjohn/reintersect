import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import {
  at,
  brunoContext,
  createAllDbsLayer,
  fabiaContext,
  grantMemberShare,
  runZQL,
  seedConversation,
} from "#__test__/index";
import { aiQueries } from "#queries/ai";

interface SeedSandboxOptions {
  conversationId: string;
}

const seedSandbox = Effect.fn("test.seedSandbox")(function* ({
  conversationId,
}: SeedSandboxOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversationCodingSandbox.create({
    data: {
      id,
      conversationId,
      vercelSandboxName: `sandbox-${id}`,
      state: "Running",
      lastTurnAt: at(0),
      expiresAt: at(60),
    },
  });

  return id;
});

interface SeedPreviewOptions {
  sandboxId: string;
  port: number;
  name: string;
  state?: "WaitingForServer" | "Active" | "Stopped" | "Unavailable";
}

const seedPreview = Effect.fn("test.seedPreview")(function* ({
  sandboxId,
  port,
  name,
  state,
}: SeedPreviewOptions) {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.memberAgentConversationCodingPreview.create({
    data: {
      id,
      sandboxId,
      port,
      name,
      hostname: `${port}-${id}.previews.reintersect.test`,
      state: state ?? "Active",
    },
  });

  return id;
});

interface SeedConversationWithPreviewsOptions {
  memberId: string;
  deletedAt?: Date;
}

const seedConversationWithPreviews = Effect.fn("test.seedConversationWithPreviews")(function* (
  options: SeedConversationWithPreviewsOptions,
) {
  const conversationId = yield* seedConversation({ ...options, lastMessageAt: at(0) });
  const sandboxId = yield* seedSandbox({ conversationId });
  const web = yield* seedPreview({ sandboxId, port: 3000, name: "Storefront" });
  const admin = yield* seedPreview({
    sandboxId,
    port: 5173,
    name: "Admin",
    state: "WaitingForServer",
  });

  return { admin, conversationId, sandboxId, web };
});

describe("ai.codingPreviews", () => {
  it.effect(
    "returns the owner's previews by ascending port with their sandbox state",
    () =>
      Effect.gen(function* () {
        const { admin, conversationId, web } = yield* seedConversationWithPreviews({
          memberId: BRUNO_MEMBER_ID,
        });

        const rows = yield* runZQL(
          aiQueries.codingPreviews.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(rows.map(({ id }) => id)).toStrictEqual([web, admin]);
        expect(rows.map(({ state }) => state)).toStrictEqual(["Active", "WaitingForServer"]);
        expect(rows.map(({ sandbox }) => sandbox?.state)).toStrictEqual(["Running", "Running"]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "excludes previews from another conversation's sandbox",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedConversationWithPreviews({
          memberId: BRUNO_MEMBER_ID,
        });
        const other = yield* seedConversationWithPreviews({ memberId: BRUNO_MEMBER_ID });

        const rows = yield* runZQL(
          aiQueries.codingPreviews.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(rows.map(({ id }) => id)).not.toContain(other.web);
        expect(rows.map(({ id }) => id)).not.toContain(other.admin);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns nothing to a member the conversation was never shared with",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedConversationWithPreviews({
          memberId: BRUNO_MEMBER_ID,
        });

        const rows = yield* runZQL(
          aiQueries.codingPreviews.fn({ args: { conversationId }, ctx: fabiaContext }),
        );

        expect(rows).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "returns the previews once the conversation is shared with that member",
    () =>
      Effect.gen(function* () {
        const { admin, conversationId, web } = yield* seedConversationWithPreviews({
          memberId: BRUNO_MEMBER_ID,
        });

        yield* grantMemberShare({
          conversationId,
          memberId: FABIA_MEMBER_ID,
          permission: "read",
        });

        const rows = yield* runZQL(
          aiQueries.codingPreviews.fn({ args: { conversationId }, ctx: fabiaContext }),
        );

        expect(rows.map(({ id }) => id)).toStrictEqual([web, admin]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides the previews of a soft-deleted conversation from its owner",
    () =>
      Effect.gen(function* () {
        const { conversationId } = yield* seedConversationWithPreviews({
          memberId: BRUNO_MEMBER_ID,
          deletedAt: at(5),
        });

        const rows = yield* runZQL(
          aiQueries.codingPreviews.fn({ args: { conversationId }, ctx: brunoContext }),
        );

        expect(rows).toStrictEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
