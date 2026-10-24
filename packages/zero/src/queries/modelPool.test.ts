import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  AUSTIN_USER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  queryJoins,
  queryRelations,
  runZQL,
} from "#__test__/index";
import { aiQueries } from "#queries/ai";
import { modelPoolQueries } from "#queries/modelPool";

const WORKSPACE_ACCOUNT_ID = "mpoolworkspaceaccount1";
const SANDBOX_ACCOUNT_ID = "mpoolsandboxaccount001";
const FABIA_ACCOUNT_ID = "mpoolfabiapersonal0001";
const AUSTIN_ACCOUNT_ID = "mpoolaustinpersonal001";
const BRUNO_ACCOUNT_ID = "mpoolbrunopersonal0001";

const sandboxCtx = Effect.fn("test.sandboxCtx")(function* (userId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId },
    select: { id: true },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId };
});

const seedPool = Effect.fn("test.seedModelPool")(function* () {
  const db = yield* PrismaService;

  const brunoSandbox = yield* sandboxCtx(BRUNO_USER_ID);

  yield* db.thirdPartyModelAuth.createMany({
    data: [
      {
        id: WORKSPACE_ACCOUNT_ID,
        organizationId: REINTERSECT_ORG_ID,
        connectedByMemberId: BRUNO_MEMBER_ID,
        provider: "AnthropicClaudeCode",
        providerAccountId: "team-claude",
        accountEmail: "team@reintersect.test",
      },
      {
        id: SANDBOX_ACCOUNT_ID,
        organizationId: SANDBOX_ORG_ID,
        connectedByMemberId: brunoSandbox.memberId,
        provider: "OpenAICodex",
        providerAccountId: "sandbox-codex",
        accountEmail: "sandbox@reintersect.test",
      },
      {
        id: FABIA_ACCOUNT_ID,
        userId: FABIA_USER_ID,
        provider: "OpenAICodex",
        providerAccountId: "fabia-codex",
        accountEmail: "fabia@personal.test",
      },
      {
        id: AUSTIN_ACCOUNT_ID,
        userId: AUSTIN_USER_ID,
        provider: "AnthropicClaudeCode",
        providerAccountId: "austin-claude",
        accountEmail: "austin@personal.test",
      },
      {
        id: BRUNO_ACCOUNT_ID,
        userId: BRUNO_USER_ID,
        provider: "AnthropicClaudeCode",
        providerAccountId: "bruno-claude",
        accountEmail: "bruno@personal.test",
      },
    ],
  });
  yield* db.modelAccountScopedLimit.createMany({
    data: [
      { authId: WORKSPACE_ACCOUNT_ID, family: "opus", label: "Opus", observedAt: new Date() },
      { authId: FABIA_ACCOUNT_ID, family: "gpt", label: "GPT", observedAt: new Date() },
    ],
  });
  yield* db.workspaceModelShare.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        authId: FABIA_ACCOUNT_ID,
        sharedByMemberId: FABIA_MEMBER_ID,
        reservePercent: 75,
        createdAt: new Date("2026-10-01T09:00:00.000Z"),
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        authId: AUSTIN_ACCOUNT_ID,
        sharedByMemberId: AUSTIN_MEMBER_ID,
        reservePercent: 25,
        createdAt: new Date("2026-10-02T09:00:00.000Z"),
      },
      {
        organizationId: SANDBOX_ORG_ID,
        authId: BRUNO_ACCOUNT_ID,
        sharedByMemberId: brunoSandbox.memberId,
      },
    ],
  });
});

describe("modelPool.workspaceAccounts", () => {
  it.effect(
    "gives owners and admins every workspace-owned account with its limits and who connected it",
    Effect.fn(
      function* () {
        yield* seedPool();

        const owner = yield* runZQL(
          modelPoolQueries.workspaceAccounts.fn({ args: undefined, ctx: BRUNO_CTX }),
        );
        const admin = yield* runZQL(
          modelPoolQueries.workspaceAccounts.fn({ args: undefined, ctx: AUSTIN_CTX }),
        );

        expect(owner.map(({ id }) => id)).toStrictEqual([WORKSPACE_ACCOUNT_ID]);
        expect(owner[0]).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          userId: null,
          provider: "AnthropicClaudeCode",
          accountEmail: "team@reintersect.test",
          scopedLimits: [expect.objectContaining({ family: "opus" })],
          connectedByMember: expect.objectContaining({
            id: BRUNO_MEMBER_ID,
            user: expect.objectContaining({ id: BRUNO_USER_ID }),
          }),
        });
        expect(admin.map(({ id }) => id)).toStrictEqual([WORKSPACE_ACCOUNT_ID]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "returns nothing to a member who isn't an owner or admin",
    Effect.fn(
      function* () {
        yield* seedPool();

        const member = yield* runZQL(
          modelPoolQueries.workspaceAccounts.fn({ args: undefined, ctx: FABIA_CTX }),
        );

        expect(member).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps each workspace's accounts to that workspace's admins",
    Effect.fn(
      function* () {
        yield* seedPool();

        const brunoSandbox = yield* sandboxCtx(BRUNO_USER_ID);
        const sandbox = yield* runZQL(
          modelPoolQueries.workspaceAccounts.fn({ args: undefined, ctx: brunoSandbox }),
        );
        const crossed = yield* runZQL(
          modelPoolQueries.workspaceAccounts.fn({
            args: undefined,
            ctx: { ...BRUNO_CTX, orgId: SANDBOX_ORG_ID },
          }),
        );

        expect(sandbox.map(({ id }) => id)).toStrictEqual([SANDBOX_ACCOUNT_ID]);
        expect(crossed).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("modelPool.shares", () => {
  it.effect(
    "gives owners and admins every share in the workspace with its account and sharer",
    Effect.fn(
      function* () {
        yield* seedPool();

        const owner = yield* runZQL(
          modelPoolQueries.shares.fn({ args: undefined, ctx: BRUNO_CTX }),
        );
        const admin = yield* runZQL(
          modelPoolQueries.shares.fn({ args: undefined, ctx: AUSTIN_CTX }),
        );

        expect(owner.map(({ authId }) => authId)).toStrictEqual([
          FABIA_ACCOUNT_ID,
          AUSTIN_ACCOUNT_ID,
        ]);
        expect(owner[0]).toMatchObject({
          reservePercent: 75,
          auth: expect.objectContaining({
            id: FABIA_ACCOUNT_ID,
            accountEmail: "fabia@personal.test",
            scopedLimits: [expect.objectContaining({ family: "gpt" })],
          }),
          sharedByMember: expect.objectContaining({
            id: FABIA_MEMBER_ID,
            user: expect.objectContaining({ id: FABIA_USER_ID }),
          }),
        });
        expect(admin.map(({ authId }) => authId)).toStrictEqual([
          FABIA_ACCOUNT_ID,
          AUSTIN_ACCOUNT_ID,
        ]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "gives a member only their own shares",
    Effect.fn(
      function* () {
        yield* seedPool();

        const member = yield* runZQL(
          modelPoolQueries.shares.fn({ args: undefined, ctx: FABIA_CTX }),
        );

        expect(member).toHaveLength(1);
        expect(member[0]).toMatchObject({
          authId: FABIA_ACCOUNT_ID,
          sharedByMemberId: FABIA_MEMBER_ID,
          auth: expect.objectContaining({ userId: FABIA_USER_ID }),
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps shares inside their workspace and away from mismatched sessions",
    Effect.fn(
      function* () {
        yield* seedPool();

        const brunoSandbox = yield* sandboxCtx(BRUNO_USER_ID);
        const fabiaSandbox = yield* sandboxCtx(FABIA_USER_ID);
        const sandboxOwner = yield* runZQL(
          modelPoolQueries.shares.fn({ args: undefined, ctx: brunoSandbox }),
        );
        const sandboxMember = yield* runZQL(
          modelPoolQueries.shares.fn({ args: undefined, ctx: fabiaSandbox }),
        );
        const crossed = yield* runZQL(
          modelPoolQueries.shares.fn({
            args: undefined,
            ctx: { ...BRUNO_CTX, orgId: SANDBOX_ORG_ID },
          }),
        );
        const mismatched = yield* runZQL(
          modelPoolQueries.shares.fn({
            args: undefined,
            ctx: { ...FABIA_CTX, userId: BRUNO_USER_ID },
          }),
        );

        expect(sandboxOwner.map(({ authId }) => authId)).toStrictEqual([BRUNO_ACCOUNT_ID]);
        expect(sandboxMember).toStrictEqual([]);
        expect(crossed).toStrictEqual([]);
        expect(mismatched).toStrictEqual([]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "leaves out a share whose sharer was deactivated, as the pool does",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedPool();
        yield* db.member.update({ where: { id: AUSTIN_MEMBER_ID }, data: { deactivated: true } });

        const owner = yield* runZQL(
          modelPoolQueries.shares.fn({ args: undefined, ctx: BRUNO_CTX }),
        );

        expect(owner.map(({ authId }) => authId)).toStrictEqual([FABIA_ACCOUNT_ID]);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it("never gates on the account row, so no account syncs through an exists", () => {
    const query = modelPoolQueries.shares.fn({ args: undefined, ctx: FABIA_CTX });
    const joins = queryJoins(query);

    expect(joins.filter(({ path }) => path.includes("auth"))).toStrictEqual([]);
    expect(joins.filter(({ path }) => path === "workspaceModelShare>organization")).toEqual(
      expect.arrayContaining([expect.objectContaining({ scalar: true, pins: ["id"] })]),
    );
    expect(joins.filter(({ path }) => path === "workspaceModelShare>sharedByMember")).toEqual([
      expect.objectContaining({ scalar: undefined, pins: ["deactivated", "organizationId"] }),
    ]);
    expect(queryRelations(query)).toContain("workspaceModelShare.auth.scopedLimits");
  });
});

describe("ai.modelProviders", () => {
  it.effect(
    "never lists a workspace-owned account among a person's own accounts",
    Effect.fn(
      function* () {
        yield* seedPool();

        const personal = yield* runZQL(aiQueries.modelProviders.fn({ args: {}, ctx: BRUNO_CTX }));

        expect(personal.map(({ id }) => id)).toContain(BRUNO_ACCOUNT_ID);
        expect(personal.map(({ id }) => id)).not.toContain(WORKSPACE_ACCOUNT_ID);
        expect(personal.every(({ userId }) => userId === BRUNO_USER_ID)).toBe(true);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

const seedPoolStatus = Effect.fn("test.seedModelPoolStatus")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceModelPoolStatus.createMany({
    data: [
      { organizationId: REINTERSECT_ORG_ID, claudeUsable: true, codexUsable: false },
      { organizationId: SANDBOX_ORG_ID, claudeUsable: false, codexUsable: true },
    ],
  });
});

describe("modelPool.status", () => {
  it.effect(
    "tells every member whether the workspace has a usable subscription",
    Effect.fn(
      function* () {
        yield* seedPoolStatus();

        const member = yield* runZQL(
          modelPoolQueries.status.fn({ args: undefined, ctx: FABIA_CTX }),
        );
        const owner = yield* runZQL(
          modelPoolQueries.status.fn({ args: undefined, ctx: BRUNO_CTX }),
        );

        expect(member).toMatchObject({
          organizationId: REINTERSECT_ORG_ID,
          claudeUsable: true,
          codexUsable: false,
        });
        expect(owner).toMatchObject({ organizationId: REINTERSECT_ORG_ID });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "keeps each workspace's status inside that workspace",
    Effect.fn(
      function* () {
        yield* seedPoolStatus();

        const fabiaSandbox = yield* sandboxCtx(FABIA_USER_ID);
        const sandbox = yield* runZQL(
          modelPoolQueries.status.fn({ args: undefined, ctx: fabiaSandbox }),
        );
        const crossed = yield* runZQL(
          modelPoolQueries.status.fn({
            args: undefined,
            ctx: { ...FABIA_CTX, orgId: SANDBOX_ORG_ID },
          }),
        );
        const mismatched = yield* runZQL(
          modelPoolQueries.status.fn({
            args: undefined,
            ctx: { ...FABIA_CTX, userId: BRUNO_USER_ID },
          }),
        );

        expect(sandbox).toMatchObject({
          organizationId: SANDBOX_ORG_ID,
          claudeUsable: false,
          codexUsable: true,
        });
        expect(crossed).toBeUndefined();
        expect(mismatched).toBeUndefined();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it("gates on the caller's own membership with a pinned scalar workspace", () => {
    const joins = queryJoins(modelPoolQueries.status.fn({ args: undefined, ctx: FABIA_CTX }));

    expect(joins).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "workspaceModelPoolStatus>organization",
          scalar: true,
          pins: ["id"],
        }),
        expect.objectContaining({
          path: "workspaceModelPoolStatus>organization>members",
          scalar: true,
        }),
      ]),
    );
  });
});
