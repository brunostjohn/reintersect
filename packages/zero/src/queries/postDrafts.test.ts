import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { postDraftQueries } from "#queries/postDrafts";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const BRUNO_CTX = {
  memberId: BRUNO_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: BRUNO_USER_ID,
};

const AUSTIN_CTX = {
  memberId: AUSTIN_MEMBER_ID,
  orgId: REINTERSECT_ORG_ID,
  userId: AUSTIN_USER_ID,
};

const createBrunoDraft = Effect.fn("createBrunoDraft")(function* () {
  const db = yield* PrismaService;
  const id = createId();

  yield* db.postDraft.create({
    data: {
      id,
      memberId: BRUNO_MEMBER_ID,
      teamId: BRUNO_TEAM_ID,
      title: doc("draft title"),
      content: doc("draft body"),
    },
  });

  return id;
});

describe("postDrafts.byId", () => {
  it.effect(
    "returns the owner's draft and hides it from other members",
    () =>
      Effect.gen(function* () {
        const id = yield* createBrunoDraft();

        const owned = yield* runZQL(postDraftQueries.byId.fn({ args: { id }, ctx: BRUNO_CTX }));
        const foreign = yield* runZQL(postDraftQueries.byId.fn({ args: { id }, ctx: AUSTIN_CTX }));
        const missing = yield* runZQL(
          postDraftQueries.byId.fn({ args: { id: createId() }, ctx: BRUNO_CTX }),
        );

        expect(owned?.id).toBe(id);
        expect(owned?.teamId).toBe(BRUNO_TEAM_ID);
        expect(foreign).toBeUndefined();
        expect(missing).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lists only the owner's drafts, most recently edited first",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const older = yield* createBrunoDraft();
        const newer = yield* createBrunoDraft();
        yield* db.postDraft.update({
          where: { id: older },
          data: { updatedAt: new Date("2026-01-01T00:00:00.000Z") },
        });
        yield* db.postDraft.update({
          where: { id: newer },
          data: { updatedAt: new Date("2026-02-01T00:00:00.000Z") },
        });
        yield* db.postDraft.create({
          data: {
            id: createId(),
            memberId: AUSTIN_MEMBER_ID,
            title: doc("austins"),
            content: doc("austins body"),
          },
        });

        const brunoDrafts = yield* runZQL(
          postDraftQueries.mine.fn({ args: undefined, ctx: BRUNO_CTX }),
        );

        expect(brunoDrafts.map(({ id }) => id)).toEqual([newer, older]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "hides drafts from a deactivated member",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const id = yield* createBrunoDraft();

        yield* db.member.update({
          where: { id: BRUNO_MEMBER_ID },
          data: { deactivated: true },
        });

        const result = yield* runZQL(postDraftQueries.byId.fn({ args: { id }, ctx: BRUNO_CTX }));

        expect(result).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
