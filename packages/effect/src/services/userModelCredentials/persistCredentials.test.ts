import type { ModelAccountKind, ModelProvider } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { isCuid } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, Ref } from "effect";
import {
  findLegacyAccount,
  persistCredentials,
} from "#services/userModelCredentials/persistCredentials";
import {
  type AccountIdentity,
  CredentialOwner,
  type SpecificsWithoutDBAKeys,
} from "#types/modelAuth";

const definedFields = <A extends object>(value: A) =>
  Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as Partial<A>;

interface StoredAccount {
  readonly id: string;
  readonly userId: string;
  readonly provider: ModelProvider;
  readonly providerAccountId: string;
  readonly accountEmail: string | null;
  readonly accountKind: ModelAccountKind | null;
  readonly organizationName: string | null;
  readonly planType: string | null;
  readonly planName: string | null;
}

type AccountColumns = Omit<StoredAccount, "id">;

type AccountKey = Pick<StoredAccount, "userId" | "provider" | "providerAccountId">;

interface UniqueArgs {
  readonly where: { readonly userId_provider_providerAccountId: AccountKey };
}

interface UpsertArgs extends UniqueArgs {
  readonly update: Partial<AccountColumns>;
  readonly create: AccountKey & Partial<AccountColumns>;
}

const sameKey = (key: AccountKey) => (row: StoredAccount) =>
  row.userId === key.userId &&
  row.provider === key.provider &&
  row.providerAccountId === key.providerAccountId;

const createdRow = (stored: ReadonlyArray<StoredAccount>, create: UpsertArgs["create"]) => ({
  id: `auth_${stored.length + 1}`,
  userId: create.userId,
  provider: create.provider,
  providerAccountId: create.providerAccountId,
  accountEmail: create.accountEmail ?? null,
  accountKind: create.accountKind ?? null,
  organizationName: create.organizationName ?? null,
  planType: create.planType ?? null,
  planName: create.planName ?? null,
});

const upsertRows = (
  stored: ReadonlyArray<StoredAccount>,
  { where, update, create }: UpsertArgs,
) => {
  const matches = sameKey(where.userId_provider_providerAccountId);
  const known = definedFields(update);

  return Array.some(stored, matches)
    ? Array.map(stored, (row) => (matches(row) ? { ...row, ...known } : row))
    : Array.append(stored, createdRow(stored, create));
};

const prismaLayer = (rows: Ref.Ref<ReadonlyArray<StoredAccount>>) =>
  Layer.succeed(PrismaService, {
    thirdPartyModelAuth: {
      findUnique: ({ where }: UniqueArgs) =>
        Ref.get(rows).pipe(
          Effect.map(
            (stored) => stored.find(sameKey(where.userId_provider_providerAccountId)) ?? null,
          ),
        ),
      upsert: (args: UpsertArgs) =>
        Ref.update(rows, (stored) => upsertRows(stored, args)).pipe(Effect.as({})),
    },
  } as unknown as PrismaService);

const codex = (
  overrides: Partial<SpecificsWithoutDBAKeys<"OpenAICodex">>,
): SpecificsWithoutDBAKeys<"OpenAICodex"> => ({
  accessToken: "codex-access",
  refreshToken: "codex-refresh",
  idToken: null,
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: "acct-1",
  email: "first@example.com",
  scope: null,
  tokenType: "Bearer",
  ...overrides,
});

const claudeCode = (
  overrides: Partial<SpecificsWithoutDBAKeys<"AnthropicClaudeCode">>,
): SpecificsWithoutDBAKeys<"AnthropicClaudeCode"> => ({
  accessToken: "claude-access",
  refreshToken: "claude-refresh",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: null,
  email: "claude@example.com",
  deviceId: "a".repeat(64),
  ...overrides,
});

const NO_IDENTITY: AccountIdentity = {
  organizationId: Option.none(),
  organizationName: Option.none(),
  kind: Option.none(),
  planType: Option.none(),
  planName: Option.none(),
};

const identity = (overrides: Partial<AccountIdentity>) =>
  Option.some<AccountIdentity>({ ...NO_IDENTITY, ...overrides });

const personalMax = identity({
  organizationId: Option.some("org-personal"),
  organizationName: Option.some("Person's Organization"),
  kind: Option.some("Personal"),
  planType: Option.some("max_20x"),
  planName: Option.some("Max 20x"),
});

const acmeTeam = identity({
  organizationId: Option.some("org-acme"),
  organizationName: Option.some("Acme"),
  kind: Option.some("Organization"),
  planType: Option.some("team"),
  planName: Option.some("Team"),
});

const withRows = <A, E>(
  body: (rows: Ref.Ref<ReadonlyArray<StoredAccount>>) => Effect.Effect<A, E, PrismaService>,
  seeded: ReadonlyArray<StoredAccount> = [],
) =>
  Effect.gen(function* () {
    const rows = yield* Ref.make(seeded);

    return yield* body(rows).pipe(Effect.provide(prismaLayer(rows)));
  });

const CLAUDE_ACCOUNT = claudeCode({ accountId: "uuid-1" });

const LEGACY_ROW: StoredAccount = {
  id: "auth_legacy",
  userId: "usr_1",
  provider: "AnthropicClaudeCode",
  providerAccountId: "uuid-1",
  accountEmail: "claude@example.com",
  accountKind: null,
  organizationName: null,
  planType: "max",
  planName: null,
};

describe("persistCredentials", () => {
  it.effect("updates the stored account when the same provider account connects again", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        const first = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "OpenAICodex",
          specifics: codex({}),
          identity: Option.none(),
        });
        const second = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "OpenAICodex",
          specifics: codex({ accessToken: "rotated", email: "renamed@example.com" }),
          identity: Option.none(),
        });

        const stored = yield* Ref.get(rows);

        expect([first.outcome, second.outcome]).toStrictEqual(["Added", "Updated"]);
        expect(stored).toHaveLength(1);
        expect(stored[0]).toMatchObject({
          providerAccountId: "acct-1",
          accountEmail: "renamed@example.com",
        });
      }),
    ),
  );

  it.effect("adds a second account when a different provider account connects", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        const first = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "OpenAICodex",
          specifics: codex({}),
          identity: Option.none(),
        });
        const second = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "OpenAICodex",
          specifics: codex({ accountId: "acct-2", email: "second@example.com" }),
          identity: Option.none(),
        });

        const stored = yield* Ref.get(rows);

        expect([first.outcome, second.outcome]).toStrictEqual(["Added", "Added"]);
        expect(stored.map((row) => row.providerAccountId)).toStrictEqual(["acct-1", "acct-2"]);
      }),
    ),
  );

  it.effect("keeps the same provider account of two members apart", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "OpenAICodex",
          specifics: codex({}),
          identity: Option.none(),
        });

        const other = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_2" }),
          connectedByMemberId: Option.none(),
          provider: "OpenAICodex",
          specifics: codex({}),
          identity: Option.none(),
        });

        expect(other.outcome).toBe("Added");
        expect(yield* Ref.get(rows)).toHaveLength(2);
      }),
    ),
  );

  it.effect("identifies the account by its email when the provider reports no account id", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        const first = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: claudeCode({}),
          identity: Option.none(),
        });
        const second = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: claudeCode({ accessToken: "rotated" }),
          identity: Option.none(),
        });

        const stored = yield* Ref.get(rows);

        expect([first.outcome, second.outcome]).toStrictEqual(["Added", "Updated"]);
        expect(stored.map((row) => row.providerAccountId)).toStrictEqual(["claude@example.com"]);
      }),
    ),
  );

  it.effect("mints a fresh identity when the provider reports neither account id nor email", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        const anonymous = claudeCode({ email: null });

        const first = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: anonymous,
          identity: Option.none(),
        });
        const second = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: anonymous,
          identity: Option.none(),
        });

        const stored = yield* Ref.get(rows);

        expect([first.outcome, second.outcome]).toStrictEqual(["Added", "Added"]);
        expect(stored.every((row) => isCuid(row.providerAccountId))).toBe(true);
      }),
    ),
  );
});

describe("persistCredentials with an account identity", () => {
  it.effect("keeps one Claude account in two organizations as two accounts", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        const personal = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: CLAUDE_ACCOUNT,
          identity: personalMax,
        });
        const team = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: CLAUDE_ACCOUNT,
          identity: acmeTeam,
        });

        const stored = yield* Ref.get(rows);

        expect([personal.outcome, team.outcome]).toStrictEqual(["Added", "Added"]);
        expect(stored.map((row) => row.providerAccountId)).toStrictEqual([
          "uuid-1:org-personal",
          "uuid-1:org-acme",
        ]);
      }),
    ),
  );

  it.effect("updates the Claude account when the same organization connects again", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        const first = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: CLAUDE_ACCOUNT,
          identity: acmeTeam,
        });
        const second = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: claudeCode({ accountId: "uuid-1", accessToken: "rotated" }),
          identity: acmeTeam,
        });

        const stored = yield* Ref.get(rows);

        expect([first.outcome, second.outcome]).toStrictEqual(["Added", "Updated"]);
        expect(stored.map((row) => row.providerAccountId)).toStrictEqual(["uuid-1:org-acme"]);
      }),
    ),
  );

  it.effect("never takes over a Claude account stored before organizations were known", () =>
    withRows(
      (rows) =>
        Effect.gen(function* () {
          const connected = yield* persistCredentials({
            owner: CredentialOwner.User({ userId: "usr_1" }),
            connectedByMemberId: Option.none(),
            provider: "AnthropicClaudeCode",
            specifics: CLAUDE_ACCOUNT,
            identity: acmeTeam,
          });

          const stored = yield* Ref.get(rows);

          expect(connected.outcome).toBe("Added");
          expect(stored.map((row) => row.providerAccountId)).toStrictEqual([
            "uuid-1",
            "uuid-1:org-acme",
          ]);
        }),
      [LEGACY_ROW],
    ),
  );

  it.effect("records the kind, organization and plan of a new account", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: CLAUDE_ACCOUNT,
          identity: acmeTeam,
        });

        expect(yield* Ref.get(rows)).toStrictEqual([
          {
            id: "auth_1",
            userId: "usr_1",
            provider: "AnthropicClaudeCode",
            providerAccountId: "uuid-1:org-acme",
            accountEmail: "claude@example.com",
            accountKind: "Organization",
            organizationName: "Acme",
            planType: "team",
            planName: "Team",
          },
        ]);
      }),
    ),
  );

  it.effect("keeps known identity details when a reconnect reports fewer", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: CLAUDE_ACCOUNT,
          identity: acmeTeam,
        });
        yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "AnthropicClaudeCode",
          specifics: CLAUDE_ACCOUNT,
          identity: identity({
            organizationId: Option.some("org-acme"),
            planType: Option.some("enterprise"),
          }),
        });

        expect(yield* Ref.get(rows)).toMatchObject([
          {
            accountKind: "Organization",
            organizationName: "Acme",
            planType: "enterprise",
            planName: "Team",
          },
        ]);
      }),
    ),
  );

  it.effect("keeps the ChatGPT account id as the Codex identity", () =>
    withRows((rows) =>
      Effect.gen(function* () {
        const workspace = yield* persistCredentials({
          owner: CredentialOwner.User({ userId: "usr_1" }),
          connectedByMemberId: Option.none(),
          provider: "OpenAICodex",
          specifics: codex({}),
          identity: identity({
            organizationId: Option.some("acct-1"),
            organizationName: Option.some("Acme"),
            kind: Option.some("Organization"),
            planType: Option.some("business"),
            planName: Option.some("Business"),
          }),
        });

        expect(workspace.outcome).toBe("Added");
        expect(yield* Ref.get(rows)).toMatchObject([
          {
            providerAccountId: "acct-1",
            accountKind: "Organization",
            organizationName: "Acme",
            planName: "Business",
          },
        ]);
      }),
    ),
  );
});

describe("findLegacyAccount", () => {
  it.effect("finds the Claude account stored under its bare account id", () =>
    withRows(
      () =>
        Effect.gen(function* () {
          const legacy = yield* findLegacyAccount({
            owner: CredentialOwner.User({ userId: "usr_1" }),
            provider: "AnthropicClaudeCode",
            specifics: CLAUDE_ACCOUNT,
            identity: acmeTeam,
          });

          expect(legacy).toStrictEqual(Option.some("auth_legacy"));
        }),
      [LEGACY_ROW],
    ),
  );

  it.effect("looks for nothing when the organization is unknown or the provider is Codex", () =>
    withRows(
      () =>
        Effect.gen(function* () {
          const unknown = yield* findLegacyAccount({
            owner: CredentialOwner.User({ userId: "usr_1" }),
            provider: "AnthropicClaudeCode",
            specifics: CLAUDE_ACCOUNT,
            identity: Option.none(),
          });
          const codexAccount = yield* findLegacyAccount({
            owner: CredentialOwner.User({ userId: "usr_1" }),
            provider: "OpenAICodex",
            specifics: codex({ accountId: "uuid-1" }),
            identity: acmeTeam,
          });

          expect([unknown, codexAccount]).toStrictEqual([Option.none(), Option.none()]);
        }),
      [LEGACY_ROW, { ...LEGACY_ROW, id: "auth_codex", provider: "OpenAICodex" }],
    ),
  );
});
