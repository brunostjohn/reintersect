import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import { createAllDbsLayer, runZQL } from "#__test__/index";
import { customEmojiQueries } from "#queries/customEmoji";

const brunoCtx = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const seedCustomEmoji = Effect.gen(function* () {
  const db = yield* PrismaService;

  const workspace = yield* db.customEmoji.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      addedByMemberId: BRUNO_MEMBER_ID,
      name: "party",
      activeName: "party",
      image: "emoji/party.png",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
  });
  const circle = yield* db.customEmoji.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      teamId: FABIA_TEAM_ID,
      addedByMemberId: FABIA_MEMBER_ID,
      name: "fabia-wave",
      activeName: "fabia-wave",
      image: "emoji/fabia-wave.png",
      createdAt: new Date("2026-01-02T00:00:00.000Z"),
    },
  });
  const removed = yield* db.customEmoji.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      addedByMemberId: BRUNO_MEMBER_ID,
      name: "old-party",
      image: "emoji/old-party.png",
      deletedAt: new Date("2026-01-04T00:00:00.000Z"),
      createdAt: new Date("2026-01-03T00:00:00.000Z"),
    },
  });
  yield* db.customEmoji.create({
    data: {
      organizationId: SANDBOX_ORG_ID,
      name: "sandbox",
      activeName: "sandbox",
      image: "emoji/sandbox.png",
    },
  });

  return { circle, removed, workspace };
});

describe("customEmojiQueries.workspace", () => {
  it.effect("returns every emoji of the active workspace, removed ones included", () =>
    Effect.gen(function* () {
      const { circle, removed, workspace } = yield* seedCustomEmoji;

      const rows = yield* runZQL(customEmojiQueries.workspace.fn({ args: {}, ctx: brunoCtx }));

      expect(rows.map(({ id }) => id)).toEqual([workspace.id, circle.id, removed.id]);
      expect(rows[2]?.deletedAt).not.toBeNull();
      expect(rows[2]?.activeName).toBeNull();
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("returns the same rows to an ordinary member", () =>
    Effect.gen(function* () {
      const { circle, removed, workspace } = yield* seedCustomEmoji;

      const rows = yield* runZQL(
        customEmojiQueries.workspace.fn({
          args: {},
          ctx: { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID },
        }),
      );

      expect(rows.map(({ id }) => id)).toEqual([workspace.id, circle.id, removed.id]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("hides every emoji from a deactivated member and a foreign member id", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedCustomEmoji;

      const foreignRows = yield* runZQL(
        customEmojiQueries.workspace.fn({
          args: {},
          ctx: { ...brunoCtx, memberId: FABIA_MEMBER_ID },
        }),
      );

      yield* db.member.update({ where: { id: BRUNO_MEMBER_ID }, data: { deactivated: true } });

      const deactivatedRows = yield* runZQL(
        customEmojiQueries.workspace.fn({ args: {}, ctx: brunoCtx }),
      );

      expect(foreignRows).toEqual([]);
      expect(deactivatedRows).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("carries each emoji's aliases ordered by when they were added", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { circle, workspace } = yield* seedCustomEmoji;

      yield* db.customEmojiAlias.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          customEmojiId: workspace.id,
          name: "zzz-first",
          createdAt: new Date("2026-02-01T00:00:00.000Z"),
        },
      });
      yield* db.customEmojiAlias.create({
        data: {
          organizationId: REINTERSECT_ORG_ID,
          customEmojiId: workspace.id,
          name: "aaa-second",
          createdAt: new Date("2026-02-02T00:00:00.000Z"),
        },
      });

      const rows = yield* runZQL(customEmojiQueries.workspace.fn({ args: {}, ctx: brunoCtx }));
      const workspaceRow = rows.find(({ id }) => id === workspace.id);
      const circleRow = rows.find(({ id }) => id === circle.id);

      expect(workspaceRow?.aliases.map(({ name }) => name)).toEqual(["zzz-first", "aaa-second"]);
      expect(workspaceRow?.aliases[0]).toMatchObject({
        organizationId: REINTERSECT_ORG_ID,
        customEmojiId: workspace.id,
      });
      expect(circleRow?.aliases).toEqual([]);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );

  it.effect("carries who added each emoji with their user", () =>
    Effect.gen(function* () {
      const { circle, workspace } = yield* seedCustomEmoji;

      const rows = yield* runZQL(customEmojiQueries.workspace.fn({ args: {}, ctx: brunoCtx }));
      const workspaceRow = rows.find(({ id }) => id === workspace.id);
      const circleRow = rows.find(({ id }) => id === circle.id);

      expect(workspaceRow?.addedByMember?.id).toBe(BRUNO_MEMBER_ID);
      expect(workspaceRow?.addedByMember?.user?.id).toBe(BRUNO_USER_ID);
      expect(circleRow?.addedByMember?.user?.id).toBe(FABIA_USER_ID);
    }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
  );
});
