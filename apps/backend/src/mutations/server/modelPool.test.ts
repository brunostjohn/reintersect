import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test/posthog";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { Effect, Equal, Exit } from "effect";
import {
  AUSTIN_CTX,
  BRUNO_CTX,
  createServerTestLayer,
  FABIA_CTX,
  MockConfigProvider,
  runMutator,
} from "#__test__/index";
import { modelPoolServerMutators } from "#mutations/server/modelPool";

const WORKSPACE_ACCOUNT_ID = "mpoolserverworkspace01";
const FABIA_ACCOUNT_ID = "mpoolserverfabia000001";
const BRUNO_ACCOUNT_ID = "mpoolserverbruno000001";

const POOL_EVENTS = [
  "workspace_model_account_removed",
  "workspace_model_account_shared",
  "workspace_model_account_unshared",
];

const poolEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const captured = yield* posthog.getCapturedEvents;

  return captured
    .filter(({ event }) => POOL_EVENTS.includes(event))
    .map(({ event, properties }) => ({ event, properties }));
});

const seedAccounts = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.thirdPartyModelAuth.createMany({
    data: [
      {
        id: WORKSPACE_ACCOUNT_ID,
        organizationId: REINTERSECT_ORG_ID,
        connectedByMemberId: BRUNO_MEMBER_ID,
        provider: "AnthropicClaudeCode",
        providerAccountId: "server-team-claude",
      },
      {
        id: FABIA_ACCOUNT_ID,
        userId: FABIA_USER_ID,
        provider: "OpenAICodex",
        providerAccountId: "server-fabia-codex",
      },
      {
        id: BRUNO_ACCOUNT_ID,
        userId: BRUNO_USER_ID,
        provider: "AnthropicClaudeCode",
        providerAccountId: "server-bruno-claude",
      },
    ],
  });
});

const seedBrunoShare = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceModelShare.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      authId: BRUNO_ACCOUNT_ID,
      sharedByMemberId: BRUNO_MEMBER_ID,
    },
  });
});

describe("[zero.server] modelPool.removeWorkspaceAccount", () => {
  it.effect(
    "captures the removal after a workspace admin removes a workspace subscription",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedAccounts;
        yield* runMutator(modelPoolServerMutators.removeWorkspaceAccount, {
          args: { authId: WORKSPACE_ACCOUNT_ID },
          ctx: AUSTIN_CTX,
        });

        expect(
          yield* db.thirdPartyModelAuth.findUnique({ where: { id: WORKSPACE_ACCOUNT_ID } }),
        ).toBeNull();
        expect(yield* poolEvents).toMatchObject([
          {
            event: "workspace_model_account_removed",
            properties: { model_provider: "AnthropicClaudeCode" },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a member who isn't an admin without removing or capturing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedAccounts;

        const result = yield* runMutator(modelPoolServerMutators.removeWorkspaceAccount, {
          args: { authId: WORKSPACE_ACCOUNT_ID },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({
                message: "Only workspace admins and owners can remove a workspace subscription.",
              }),
            ),
          ),
        ).toBe(true);
        expect(
          yield* db.thirdPartyModelAuth.findUnique({
            where: { id: WORKSPACE_ACCOUNT_ID },
            select: { id: true },
          }),
        ).toStrictEqual({ id: WORKSPACE_ACCOUNT_ID });
        expect(yield* poolEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] modelPool.share", () => {
  it.effect(
    "captures a new share once and nothing when the share is repeated",
    Effect.fn(
      function* () {
        yield* seedAccounts;
        yield* runMutator(modelPoolServerMutators.share, {
          args: { authId: FABIA_ACCOUNT_ID, reservePercent: 25 },
          ctx: FABIA_CTX,
        });
        yield* runMutator(modelPoolServerMutators.share, {
          args: { authId: FABIA_ACCOUNT_ID, reservePercent: 75 },
          ctx: FABIA_CTX,
        });

        expect(yield* poolEvents).toMatchObject([
          {
            event: "workspace_model_account_shared",
            properties: { model_provider: "OpenAICodex", reserve_percent: 25 },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] modelPool.setReserve", () => {
  it.effect(
    "changes what the sharer keeps without capturing an event",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedAccounts;
        yield* seedBrunoShare;
        yield* runMutator(modelPoolServerMutators.setReserve, {
          args: { authId: BRUNO_ACCOUNT_ID, reservePercent: 75 },
          ctx: BRUNO_CTX,
        });

        const share = yield* db.workspaceModelShare.findUnique({
          where: {
            organizationId_authId: { organizationId: REINTERSECT_ORG_ID, authId: BRUNO_ACCOUNT_ID },
          },
          select: { reservePercent: true },
        });

        expect(share).toStrictEqual({ reservePercent: 75 });
        expect(yield* poolEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("[zero.server] modelPool.unshare", () => {
  it.effect(
    "records whether the sharer or an admin stopped sharing",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* seedAccounts;
        yield* seedBrunoShare;
        yield* db.workspaceModelShare.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            authId: FABIA_ACCOUNT_ID,
            sharedByMemberId: FABIA_MEMBER_ID,
          },
        });
        yield* runMutator(modelPoolServerMutators.unshare, {
          args: { authId: BRUNO_ACCOUNT_ID },
          ctx: BRUNO_CTX,
        });
        yield* runMutator(modelPoolServerMutators.unshare, {
          args: { authId: FABIA_ACCOUNT_ID },
          ctx: AUSTIN_CTX,
        });

        expect(
          yield* db.workspaceModelShare.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        ).toBe(0);
        expect(yield* poolEvents).toMatchObject([
          {
            event: "workspace_model_account_unshared",
            properties: { model_provider: "AnthropicClaudeCode", by: "sharer" },
          },
          {
            event: "workspace_model_account_unshared",
            properties: { model_provider: "OpenAICodex", by: "admin" },
          },
        ]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a member who neither shared the account nor administers the workspace",
    Effect.fn(
      function* () {
        yield* seedAccounts;
        yield* seedBrunoShare;

        const result = yield* runMutator(modelPoolServerMutators.unshare, {
          args: { authId: BRUNO_ACCOUNT_ID },
          ctx: FABIA_CTX,
        }).pipe(Effect.exit);

        expect(
          Equal.equals(
            result,
            Exit.fail(
              new NotAllowedException({
                message:
                  "Only the member who shared this subscription or a workspace admin can stop sharing it.",
              }),
            ),
          ),
        ).toBe(true);
        expect(yield* poolEvents).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
