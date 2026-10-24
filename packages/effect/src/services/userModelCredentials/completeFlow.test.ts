import type { ModelAccountKind, ModelProvider } from "@reintersect/database";
import type { UserModelCredentialsAdapter } from "#services/userModelCredentials/adapters/index";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaUniqueConstraintError } from "@reintersect/database";
import { Duration, Effect, Layer, Option, Ref } from "effect";
import {
  UserModelCredentialsAdapterError,
  UserModelCredentialsAdapterFailedToExecuteRequestCause,
} from "#errors/index";
import { parseAuthorizationGrant } from "#schema/authorizationGrant";
import { ClaudeCodeAdapter } from "#services/userModelCredentials/adapters/claudeCode/adapter";
import { CodexAdapter } from "#services/userModelCredentials/adapters/codex/adapter";
import { completePasteFlow, pollDeviceFlow } from "#services/userModelCredentials/completeFlow";
import { putDeviceSession, putOauthSession } from "#services/userModelCredentials/setupSession";
import { RedisTestLayer } from "#testFixtures/redis";
import {
  type AccountIdentity,
  CredentialOwner,
  type SpecificsWithoutDBAKeys,
} from "#types/modelAuth";

type StoredSpecifics =
  | SpecificsWithoutDBAKeys<"AnthropicClaudeCode">
  | SpecificsWithoutDBAKeys<"OpenAICodex">;

interface StoredAccount {
  readonly id: string;
  readonly userId: string;
  readonly provider: ModelProvider;
  readonly providerAccountId: string;
  readonly accountKind: ModelAccountKind | null;
  readonly organizationName: string | null;
  readonly specifics: StoredSpecifics | null;
}

type AccountKey = Pick<StoredAccount, "userId" | "provider" | "providerAccountId">;

interface NestedSpecifics {
  readonly create?: StoredSpecifics;
  readonly upsert?: { readonly update: StoredSpecifics };
}

interface AccountWrite {
  readonly providerAccountId?: string;
  readonly accountKind?: ModelAccountKind;
  readonly organizationName?: string;
  readonly anthropicClaudeCodeProviderSpecifics?: NestedSpecifics;
  readonly codexProviderSpecifics?: NestedSpecifics;
}

interface UpsertArgs {
  readonly where: { readonly userId_provider_providerAccountId: AccountKey };
  readonly update: AccountWrite;
  readonly create: AccountKey & AccountWrite;
}

interface UpdateManyArgs {
  readonly where: {
    readonly id: string;
    readonly userId: string;
    readonly providerAccountId?: string;
  };
  readonly data: AccountWrite;
}

type IdentityLookup = Effect.Effect<
  Option.Option<AccountIdentity>,
  UserModelCredentialsAdapterError
>;

const USER_ID = "user_01JQZX9K2M4N6P8R";

const OWNER = CredentialOwner.User({ userId: USER_ID });

const FAR_FUTURE = new Date("2099-01-01T00:00:00.000Z");

const CLAUDE_SPECIFICS: SpecificsWithoutDBAKeys<"AnthropicClaudeCode"> = {
  accessToken: "claude-access",
  refreshToken: "claude-refresh",
  expiresAt: FAR_FUTURE,
  accountId: "uuid-1",
  email: "claude@example.com",
  deviceId: "a".repeat(64),
};

const CODEX_SPECIFICS: SpecificsWithoutDBAKeys<"OpenAICodex"> = {
  accessToken: "codex-access",
  refreshToken: "codex-refresh",
  idToken: null,
  expiresAt: FAR_FUTURE,
  accountId: "acct-1",
  email: "codex@example.com",
  scope: null,
  tokenType: "Bearer",
};

const LEGACY_ACCOUNT: StoredAccount = {
  id: "auth_legacy",
  userId: USER_ID,
  provider: "AnthropicClaudeCode",
  providerAccountId: "uuid-1",
  accountKind: null,
  organizationName: null,
  specifics: { ...CLAUDE_SPECIFICS, accessToken: "legacy-access" },
};

const organization = (id: string, name: string, kind: ModelAccountKind): AccountIdentity => ({
  organizationId: Option.some(id),
  organizationName: Option.some(name),
  kind: Option.some(kind),
  planType: Option.none(),
  planName: Option.none(),
});

const ACME_TEAM = Effect.succeed(Option.some(organization("org-acme", "Acme", "Organization")));

const PERSONAL = Effect.succeed(Option.some(organization("org-personal", "Personal", "Personal")));

const identityUnavailable = Effect.fail(
  new UserModelCredentialsAdapterError({
    cause: new UserModelCredentialsAdapterFailedToExecuteRequestCause({
      originalError: Option.none(),
    }),
  }),
);

const duplicateKey = new PrismaUniqueConstraintError({
  cause: new Error("P2002") as never,
  operation: "updateMany",
  model: "ThirdPartyModelAuth",
});

const sameKey = (key: AccountKey) => (row: StoredAccount) =>
  row.userId === key.userId &&
  row.provider === key.provider &&
  row.providerAccountId === key.providerAccountId;

const writtenSpecifics = (write: AccountWrite) => {
  const nested = write.anthropicClaudeCodeProviderSpecifics ?? write.codexProviderSpecifics;

  return nested?.upsert?.update ?? nested?.create;
};

const applyWrite = (row: StoredAccount, write: AccountWrite): StoredAccount => ({
  ...row,
  providerAccountId: write.providerAccountId ?? row.providerAccountId,
  accountKind: write.accountKind ?? row.accountKind,
  organizationName: write.organizationName ?? row.organizationName,
  specifics: writtenSpecifics(write) ?? row.specifics,
});

const upsertRows = (
  stored: ReadonlyArray<StoredAccount>,
  { where, update, create }: UpsertArgs,
) => {
  const matches = sameKey(where.userId_provider_providerAccountId);

  const created = applyWrite(
    {
      id: `auth_${stored.length + 1}`,
      userId: create.userId,
      provider: create.provider,
      providerAccountId: create.providerAccountId,
      accountKind: null,
      organizationName: null,
      specifics: null,
    },
    create,
  );

  return stored.some(matches)
    ? stored.map((row) => (matches(row) ? applyWrite(row, update) : row))
    : [...stored, created];
};

const updateRows = (stored: ReadonlyArray<StoredAccount>, { where, data }: UpdateManyArgs) => {
  const matches = (row: StoredAccount) =>
    row.id === where.id &&
    row.userId === where.userId &&
    (where.providerAccountId === undefined || row.providerAccountId === where.providerAccountId);

  return {
    count: stored.filter(matches).length,
    updated: stored.map((row) => (matches(row) ? applyWrite(row, data) : row)),
  };
};

const hasDuplicateKey = (rows: ReadonlyArray<StoredAccount>) =>
  new Set(rows.map((row) => `${row.userId}:${row.provider}:${row.providerAccountId}`)).size <
  rows.length;

const withSpecificsRelations = (row: StoredAccount) => ({
  ...row,
  anthropicClaudeCodeProviderSpecifics:
    row.provider === "AnthropicClaudeCode" ? row.specifics : null,
  codexProviderSpecifics: row.provider === "OpenAICodex" ? row.specifics : null,
});

const prismaLayer = (rows: Ref.Ref<ReadonlyArray<StoredAccount>>) =>
  Layer.succeed(PrismaService, {
    thirdPartyModelAuth: {
      findUnique: ({ where }: Pick<UpsertArgs, "where">) =>
        Ref.get(rows).pipe(
          Effect.map(
            (stored) => stored.find(sameKey(where.userId_provider_providerAccountId)) ?? null,
          ),
        ),
      findFirst: ({ where }: Pick<UpdateManyArgs, "where">) =>
        Ref.get(rows).pipe(
          Effect.map((stored) => {
            const row = stored.find(({ id, userId }) => id === where.id && userId === where.userId);

            return row === undefined ? null : withSpecificsRelations(row);
          }),
        ),
      upsert: (args: UpsertArgs) =>
        Ref.update(rows, (stored) => upsertRows(stored, args)).pipe(Effect.as({})),
      updateMany: (args: UpdateManyArgs) =>
        Ref.get(rows).pipe(
          Effect.map((stored) => updateRows(stored, args)),
          Effect.filterOrFail(
            ({ updated }) => !hasDuplicateKey(updated),
            () => duplicateKey,
          ),
          Effect.tap(({ updated }) => Ref.set(rows, updated)),
          Effect.map(({ count }) => ({ count })),
        ),
    },
  } as unknown as PrismaService);

const claudeAdapter = (identities: Readonly<Record<string, IdentityLookup>>) =>
  ({
    ...ClaudeCodeAdapter,
    completeCallback: () => Effect.succeed(CLAUDE_SPECIFICS),
    fetchIdentity: (specifics: SpecificsWithoutDBAKeys<"AnthropicClaudeCode">) =>
      identities[specifics.accessToken] ?? identityUnavailable,
  }) satisfies UserModelCredentialsAdapter<"AnthropicClaudeCode">;

const codexAdapter = {
  ...CodexAdapter,
  deviceAuth: {
    ...CodexAdapter.deviceAuth,
    pollUserCode: () =>
      Effect.succeed({
        _tag: "Authorized" as const,
        authorizationCode: "device-code",
        codeVerifier: "device-verifier",
      }),
    completeAuthorization: () => Effect.succeed(CODEX_SPECIFICS),
  },
  fetchIdentity: () => identityUnavailable,
} satisfies UserModelCredentialsAdapter<"OpenAICodex">;

const withAccounts = <A, E, R>(
  seeded: ReadonlyArray<StoredAccount>,
  body: Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const rows = yield* Ref.make(seeded);

    const result = yield* body.pipe(Effect.provide(prismaLayer(rows)));

    return { result, rows: yield* Ref.get(rows) };
  }).pipe(Effect.provide(Layer.merge(RedisTestLayer, FetchHttpClient.layer)));

const pasteFlow = (identities: Readonly<Record<string, IdentityLookup>>) =>
  Effect.gen(function* () {
    yield* putOauthSession({
      provider: "AnthropicClaudeCode",
      userId: USER_ID,
      owner: OWNER,
      state: "state",
      verifier: "verifier",
      ttl: Duration.minutes(10),
    });

    return yield* completePasteFlow({
      provider: "AnthropicClaudeCode",
      userId: USER_ID,
      owner: OWNER,
      connectedByMemberId: Option.none(),
      adapter: claudeAdapter(identities),
      grant: parseAuthorizationGrant("code#state"),
    });
  });

describe("completePasteFlow", () => {
  it.effect("stores the organization the account connected with", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* withAccounts([], pasteFlow({ "claude-access": ACME_TEAM }));

      expect(result.outcome).toBe("Added");
      expect(rows).toMatchObject([
        {
          providerAccountId: "uuid-1:org-acme",
          accountKind: "Organization",
          organizationName: "Acme",
        },
      ]);
    }),
  );

  it.effect("still connects the account when its identity cannot be read", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* withAccounts([], pasteFlow({}));

      expect(result).toStrictEqual({
        email: Option.some("claude@example.com"),
        outcome: "Added",
      });
      expect(rows).toMatchObject([{ providerAccountId: "uuid-1", accountKind: null }]);
    }),
  );
});

describe("completePasteFlow with a Claude account stored before organizations", () => {
  it.effect("takes the stored account over when it belongs to the same organization", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* withAccounts(
        [LEGACY_ACCOUNT],
        pasteFlow({ "claude-access": ACME_TEAM, "legacy-access": ACME_TEAM }),
      );

      expect(result.outcome).toBe("Updated");
      expect(rows).toMatchObject([
        {
          id: "auth_legacy",
          providerAccountId: "uuid-1:org-acme",
          specifics: { accessToken: "claude-access" },
        },
      ]);
    }),
  );

  it.effect("moves the stored account to its own organization before adding the new one", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* withAccounts(
        [LEGACY_ACCOUNT],
        pasteFlow({ "claude-access": ACME_TEAM, "legacy-access": PERSONAL }),
      );

      expect(result.outcome).toBe("Added");
      expect(rows).toMatchObject([
        {
          id: "auth_legacy",
          providerAccountId: "uuid-1:org-personal",
          accountKind: "Personal",
          specifics: { accessToken: "legacy-access" },
        },
        {
          providerAccountId: "uuid-1:org-acme",
          accountKind: "Organization",
          specifics: { accessToken: "claude-access" },
        },
      ]);
    }),
  );

  it.effect("leaves the stored account alone when its organization cannot be read", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* withAccounts(
        [LEGACY_ACCOUNT],
        pasteFlow({ "claude-access": ACME_TEAM }),
      );

      expect(result.outcome).toBe("Added");
      expect(rows).toHaveLength(2);
      expect(rows[0]).toStrictEqual(LEGACY_ACCOUNT);
      expect(rows[1]).toMatchObject({ providerAccountId: "uuid-1:org-acme" });
    }),
  );
});

describe("pollDeviceFlow", () => {
  it.effect("still connects the account when its identity cannot be read", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* withAccounts(
        [],
        Effect.gen(function* () {
          yield* putDeviceSession({
            provider: "OpenAICodex",
            userId: USER_ID,
            owner: OWNER,
            deviceAuthId: "device-auth",
            userCode: "ABCD-EFGH",
            verificationUrl: "https://example.test/device",
            intervalSeconds: 5,
            ttl: Duration.minutes(10),
          });

          return yield* pollDeviceFlow({
            provider: "OpenAICodex",
            userId: USER_ID,
            owner: OWNER,
            connectedByMemberId: Option.none(),
            adapter: codexAdapter,
          });
        }),
      );

      expect(result).toStrictEqual({
        _tag: "Authorized",
        email: Option.some("codex@example.com"),
        outcome: "Added",
      });
      expect(rows).toMatchObject([{ providerAccountId: "acct-1" }]);
    }),
  );
});
