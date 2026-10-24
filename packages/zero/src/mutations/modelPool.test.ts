import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
  SANDBOX_ORG_ID,
} from "@reintersect/database";
import { Effect, Either, Exit, Schema } from "effect";
import { NoSuchElementException } from "effect/Cause";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createAllDbsLayer,
  FABIA_CTX,
  runMutator,
  runTransaction,
} from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { ModelShareArgsSchema, modelPoolClientMutators } from "#mutations/modelPool";

const WORKSPACE_ACCOUNT_ID = "mpoolworkspaceaccount1";
const FABIA_ACCOUNT_ID = "mpoolfabiapersonal0001";
const BRUNO_ACCOUNT_ID = "mpoolbrunopersonal0001";

const sandboxCtx = Effect.fn("test.sandboxCtx")(function* (userId: string) {
  const db = yield* PrismaService;

  const member = yield* db.member.findFirstOrThrow({
    where: { organizationId: SANDBOX_ORG_ID, userId },
    select: { id: true },
  });

  return { memberId: member.id, orgId: SANDBOX_ORG_ID, userId };
});

const seedAccounts = Effect.fn("test.seedModelPoolAccounts")(function* () {
  const db = yield* PrismaService;

  yield* db.thirdPartyModelAuth.createMany({
    data: [
      {
        id: WORKSPACE_ACCOUNT_ID,
        organizationId: REINTERSECT_ORG_ID,
        connectedByMemberId: BRUNO_MEMBER_ID,
        provider: "AnthropicClaudeCode",
        providerAccountId: "team-claude",
      },
      {
        id: FABIA_ACCOUNT_ID,
        userId: FABIA_USER_ID,
        provider: "OpenAICodex",
        providerAccountId: "fabia-codex",
      },
      {
        id: BRUNO_ACCOUNT_ID,
        userId: BRUNO_USER_ID,
        provider: "AnthropicClaudeCode",
        providerAccountId: "bruno-claude",
      },
    ],
  });
});

const seedShares = Effect.fn("test.seedModelPoolShares")(function* () {
  const db = yield* PrismaService;

  yield* seedAccounts();
  yield* db.workspaceModelShare.createMany({
    data: [
      {
        organizationId: REINTERSECT_ORG_ID,
        authId: FABIA_ACCOUNT_ID,
        sharedByMemberId: FABIA_MEMBER_ID,
      },
      {
        organizationId: REINTERSECT_ORG_ID,
        authId: BRUNO_ACCOUNT_ID,
        sharedByMemberId: BRUNO_MEMBER_ID,
      },
    ],
  });
});

const findShare = Effect.fn("test.findShare")(function* (authId: string) {
  const db = yield* PrismaService;

  return yield* db.workspaceModelShare.findUnique({
    where: { organizationId_authId: { organizationId: REINTERSECT_ORG_ID, authId } },
    select: { sharedByMemberId: true, reservePercent: true, createdAt: true, updatedAt: true },
  });
});

const findAccount = Effect.fn("test.findAccount")(function* (id: string) {
  const db = yield* PrismaService;

  return yield* db.thirdPartyModelAuth.findUnique({ where: { id }, select: { id: true } });
});

describe("[zero.client] modelPool.removeWorkspaceAccount", () => {
  it.effect(
    "lets a workspace admin remove a workspace-owned subscription",
    Effect.fn(
      function* () {
        yield* seedAccounts();

        const result = yield* runTransaction(
          modelPoolClientMutators.removeWorkspaceAccount.effect({
            args: { authId: WORKSPACE_ACCOUNT_ID },
            ctx: AUSTIN_CTX,
          }),
        );

        expect(result).toStrictEqual({ provider: "AnthropicClaudeCode" });
        expect(yield* findAccount(WORKSPACE_ACCOUNT_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a member who isn't an owner or admin",
    Effect.fn(
      function* () {
        yield* seedAccounts();

        const result = yield* runMutator(modelPoolClientMutators.removeWorkspaceAccount, {
          args: { authId: WORKSPACE_ACCOUNT_ID },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message: "Only workspace admins and owners can remove a workspace subscription.",
            }),
          ),
        );
        expect(yield* findAccount(WORKSPACE_ACCOUNT_ID)).toStrictEqual({
          id: WORKSPACE_ACCOUNT_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a personal account and another workspace's account",
    Effect.fn(
      function* () {
        yield* seedAccounts();

        const brunoSandbox = yield* sandboxCtx(BRUNO_USER_ID);
        const personal = yield* runMutator(modelPoolClientMutators.removeWorkspaceAccount, {
          args: { authId: FABIA_ACCOUNT_ID },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);
        const crossed = yield* runMutator(modelPoolClientMutators.removeWorkspaceAccount, {
          args: { authId: WORKSPACE_ACCOUNT_ID },
          ctx: brunoSandbox,
        }).pipe(Effect.exit);

        expect(personal).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(crossed).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* findAccount(FABIA_ACCOUNT_ID)).toStrictEqual({ id: FABIA_ACCOUNT_ID });
        expect(yield* findAccount(WORKSPACE_ACCOUNT_ID)).toStrictEqual({
          id: WORKSPACE_ACCOUNT_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] modelPool.share", () => {
  it.effect(
    "shares the caller's own account into the workspace",
    Effect.fn(
      function* () {
        yield* seedAccounts();

        const result = yield* runTransaction(
          modelPoolClientMutators.share.effect({
            args: { authId: FABIA_ACCOUNT_ID, reservePercent: 75 },
            ctx: FABIA_CTX,
          }),
        );

        expect(result).toStrictEqual({
          provider: "OpenAICodex",
          reservePercent: 75,
          created: true,
        });
        expect(yield* findShare(FABIA_ACCOUNT_ID)).toMatchObject({
          sharedByMemberId: FABIA_MEMBER_ID,
          reservePercent: 75,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "sharing again changes what the member keeps without recreating the share",
    Effect.fn(
      function* () {
        yield* seedAccounts();
        yield* runTransaction(
          modelPoolClientMutators.share.effect({
            args: { authId: FABIA_ACCOUNT_ID, reservePercent: 75 },
            ctx: FABIA_CTX,
          }),
        );

        const first = yield* findShare(FABIA_ACCOUNT_ID);
        const again = yield* runTransaction(
          modelPoolClientMutators.share.effect({
            args: { authId: FABIA_ACCOUNT_ID, reservePercent: 25 },
            ctx: FABIA_CTX,
          }),
        );
        const after = yield* findShare(FABIA_ACCOUNT_ID);

        expect(again).toStrictEqual({
          provider: "OpenAICodex",
          reservePercent: 25,
          created: false,
        });
        expect(after?.reservePercent).toBe(25);
        expect(after?.createdAt).toStrictEqual(first?.createdAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses someone else's account and a workspace-owned account",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedAccounts();

        const someoneElses = yield* runMutator(modelPoolClientMutators.share, {
          args: { authId: BRUNO_ACCOUNT_ID, reservePercent: 50 },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);
        const workspaceOwned = yield* runMutator(modelPoolClientMutators.share, {
          args: { authId: WORKSPACE_ACCOUNT_ID, reservePercent: 50 },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(someoneElses).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(workspaceOwned).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(
          yield* db.workspaceModelShare.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        ).toBe(0);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it("accepts only 25, 50 or 75 percent kept for the sharer", () => {
    const decode = Schema.decodeUnknownEither(ModelShareArgsSchema);

    expect(
      [25, 50, 75].map((reservePercent) =>
        Either.isRight(decode({ authId: FABIA_ACCOUNT_ID, reservePercent })),
      ),
    ).toStrictEqual([true, true, true]);
    expect(
      [0, 40, 100, "50"].map((reservePercent) =>
        Either.isLeft(decode({ authId: FABIA_ACCOUNT_ID, reservePercent })),
      ),
    ).toStrictEqual([true, true, true, true]);
  });
});

describe("[zero.client] modelPool.setReserve", () => {
  it.effect(
    "lets the sharer change how much they keep",
    Effect.fn(
      function* () {
        yield* seedShares();

        const result = yield* runTransaction(
          modelPoolClientMutators.setReserve.effect({
            args: { authId: FABIA_ACCOUNT_ID, reservePercent: 25 },
            ctx: FABIA_CTX,
          }),
        );

        expect(result).toStrictEqual({
          provider: "OpenAICodex",
          reservePercent: 25,
          changed: true,
        });
        expect((yield* findShare(FABIA_ACCOUNT_ID))?.reservePercent).toBe(25);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "skips the write when the amount kept doesn't change",
    Effect.fn(
      function* () {
        yield* seedShares();

        const before = yield* findShare(FABIA_ACCOUNT_ID);
        const result = yield* runTransaction(
          modelPoolClientMutators.setReserve.effect({
            args: { authId: FABIA_ACCOUNT_ID, reservePercent: 50 },
            ctx: FABIA_CTX,
          }),
        );
        const after = yield* findShare(FABIA_ACCOUNT_ID);

        expect(result).toStrictEqual({
          provider: "OpenAICodex",
          reservePercent: 50,
          changed: false,
        });
        expect(after?.updatedAt).toStrictEqual(before?.updatedAt);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses anyone but the sharer, workspace owners included",
    Effect.fn(
      function* () {
        yield* seedShares();

        const result = yield* runMutator(modelPoolClientMutators.setReserve, {
          args: { authId: FABIA_ACCOUNT_ID, reservePercent: 25 },
          ctx: BRUNO_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message:
                "Only the member who shared this subscription can change how much they keep.",
            }),
          ),
        );
        expect((yield* findShare(FABIA_ACCOUNT_ID))?.reservePercent).toBe(50);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a share that isn't in the caller's workspace",
    Effect.fn(
      function* () {
        yield* seedShares();

        const fabiaSandbox = yield* sandboxCtx(FABIA_USER_ID);
        const result = yield* runMutator(modelPoolClientMutators.setReserve, {
          args: { authId: FABIA_ACCOUNT_ID, reservePercent: 25 },
          ctx: fabiaSandbox,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect((yield* findShare(FABIA_ACCOUNT_ID))?.reservePercent).toBe(50);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});

describe("[zero.client] modelPool.unshare", () => {
  it.effect(
    "lets the sharer stop sharing and keeps their account",
    Effect.fn(
      function* () {
        yield* seedShares();

        const result = yield* runTransaction(
          modelPoolClientMutators.unshare.effect({
            args: { authId: FABIA_ACCOUNT_ID },
            ctx: FABIA_CTX,
          }),
        );

        expect(result).toStrictEqual({ provider: "OpenAICodex", reservePercent: 50, by: "sharer" });
        expect(yield* findShare(FABIA_ACCOUNT_ID)).toBeNull();
        expect(yield* findAccount(FABIA_ACCOUNT_ID)).toStrictEqual({ id: FABIA_ACCOUNT_ID });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "lets a workspace admin stop someone else's share",
    Effect.fn(
      function* () {
        yield* seedShares();

        const result = yield* runTransaction(
          modelPoolClientMutators.unshare.effect({
            args: { authId: FABIA_ACCOUNT_ID },
            ctx: AUSTIN_CTX,
          }),
        );

        expect(result).toStrictEqual({ provider: "OpenAICodex", reservePercent: 50, by: "admin" });
        expect(yield* findShare(FABIA_ACCOUNT_ID)).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a member who neither shared it nor administers the workspace",
    Effect.fn(
      function* () {
        yield* seedShares();

        const result = yield* runMutator(modelPoolClientMutators.unshare, {
          args: { authId: BRUNO_ACCOUNT_ID },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(
          Exit.fail(
            new NotAllowedException({
              message:
                "Only the member who shared this subscription or a workspace admin can stop sharing it.",
            }),
          ),
        );
        expect(yield* findShare(BRUNO_ACCOUNT_ID)).toMatchObject({
          sharedByMemberId: BRUNO_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "refuses a share that isn't in the caller's workspace",
    Effect.fn(
      function* () {
        yield* seedShares();

        const brunoSandbox = yield* sandboxCtx(BRUNO_USER_ID);
        const result = yield* runMutator(modelPoolClientMutators.unshare, {
          args: { authId: FABIA_ACCOUNT_ID },
          ctx: brunoSandbox,
        }).pipe(Effect.exit);

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(yield* findShare(FABIA_ACCOUNT_ID)).toMatchObject({
          sharedByMemberId: FABIA_MEMBER_ID,
        });
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
