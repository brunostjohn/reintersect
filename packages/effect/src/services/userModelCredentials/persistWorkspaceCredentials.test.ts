import type { ModelProvider } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Exit, Layer, Option, Ref } from "effect";
import {
  ModelAccountConnectedPersonallyError,
  WorkspaceModelAccountLimitError,
} from "#errors/index";
import { WORKSPACE_MODEL_ACCOUNT_LIMIT } from "#schema/modelPool";
import { persistCredentials } from "#services/userModelCredentials/persistCredentials";
import {
  type AccountIdentity,
  CredentialOwner,
  type SpecificsWithoutDBAKeys,
} from "#types/modelAuth";

interface StoredAccount {
  readonly id: string;
  readonly userId: string | null;
  readonly organizationId: string | null;
  readonly connectedByMemberId: string | null;
  readonly provider: ModelProvider;
  readonly providerAccountId: string;
  readonly accountEmail: string | null;
}

interface StoredMember {
  readonly userId: string;
  readonly organizationId: string;
  readonly deactivated: boolean;
  readonly name: string;
}

interface Store {
  readonly accounts: ReadonlyArray<StoredAccount>;
  readonly members: ReadonlyArray<StoredMember>;
  readonly transactions: number;
}

interface WorkspaceKey {
  readonly organizationId: string;
  readonly provider: ModelProvider;
  readonly providerAccountId: string;
}

interface UniqueArgs {
  readonly where: { readonly organizationId_provider_providerAccountId: WorkspaceKey };
}

interface UpsertArgs extends UniqueArgs {
  readonly create: WorkspaceKey & {
    readonly connectedByMemberId: string | null;
    readonly accountEmail: string | null;
  };
  readonly update: { readonly connectedByMemberId: string | null };
}

interface AccountKeyFilter {
  readonly providerAccountId: {
    readonly in?: ReadonlyArray<string>;
    readonly startsWith?: string;
  };
}

interface PersonalArgs {
  readonly where: {
    readonly provider: ModelProvider;
    readonly OR: ReadonlyArray<AccountKeyFilter>;
    readonly accountEmail?: { readonly equals: string; readonly mode: "insensitive" };
    readonly user: {
      readonly members: {
        readonly some: { readonly organizationId: string; readonly deactivated: boolean };
      };
    };
  };
}

const ORGANIZATION_ID = "org_acme";

const WORKSPACE = CredentialOwner.Workspace({ organizationId: ORGANIZATION_ID });

const ADMIN = Option.some("mem_admin");

const sameKey = (key: WorkspaceKey) => (row: StoredAccount) =>
  row.organizationId === key.organizationId &&
  row.provider === key.provider &&
  row.providerAccountId === key.providerAccountId;

const keyMatches =
  (providerAccountId: string) =>
  ({ providerAccountId: filter }: AccountKeyFilter) =>
    Array.contains(filter.in ?? [], providerAccountId) ||
    (filter.startsWith !== undefined && providerAccountId.startsWith(filter.startsWith));

const loginMatches = (row: StoredAccount, { where }: PersonalArgs) =>
  where.accountEmail === undefined ||
  row.accountEmail?.toLowerCase() === where.accountEmail.equals.toLowerCase();

const personalOwner = (store: Store, args: PersonalArgs) => {
  const { where } = args;
  const { organizationId, deactivated } = where.user.members.some;

  return Array.findFirst(
    store.accounts,
    (row) =>
      row.userId !== null &&
      row.provider === where.provider &&
      Array.some(where.OR, keyMatches(row.providerAccountId)) &&
      loginMatches(row, args) &&
      Array.some(
        store.members,
        (member) =>
          member.userId === row.userId &&
          member.organizationId === organizationId &&
          member.deactivated === deactivated,
      ),
  ).pipe(
    Option.flatMap((row) => Array.findFirst(store.members, ({ userId }) => userId === row.userId)),
    Option.map(({ name }) => ({ user: { name } })),
    Option.getOrNull,
  );
};

const upsertRows = (
  accounts: ReadonlyArray<StoredAccount>,
  { where, create, update }: UpsertArgs,
) => {
  const matches = sameKey(where.organizationId_provider_providerAccountId);

  return Array.some(accounts, matches)
    ? Array.map(accounts, (row) => (matches(row) ? { ...row, ...update } : row))
    : Array.append(accounts, {
        id: `auth_${accounts.length + 1}`,
        userId: null,
        organizationId: create.organizationId,
        connectedByMemberId: create.connectedByMemberId,
        provider: create.provider,
        providerAccountId: create.providerAccountId,
        accountEmail: create.accountEmail,
      });
};

const prismaLayer = (store: Ref.Ref<Store>) =>
  Layer.succeed(PrismaService, {
    $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      Ref.update(store, (current) => ({ ...current, transactions: current.transactions + 1 })).pipe(
        Effect.zipRight(effect),
      ),
    thirdPartyModelAuth: {
      findUnique: ({ where }: UniqueArgs) =>
        Ref.get(store).pipe(
          Effect.map(
            ({ accounts }) =>
              accounts.find(sameKey(where.organizationId_provider_providerAccountId)) ?? null,
          ),
        ),
      findFirst: (args: PersonalArgs) =>
        Ref.get(store).pipe(Effect.map((current) => personalOwner(current, args))),
      count: ({ where }: { readonly where: { readonly organizationId: string } }) =>
        Ref.get(store).pipe(
          Effect.map(
            ({ accounts }) =>
              Array.filter(accounts, (row) => row.organizationId === where.organizationId).length,
          ),
        ),
      upsert: (args: UpsertArgs) =>
        Ref.update(store, (current) => ({
          ...current,
          accounts: upsertRows(current.accounts, args),
        })).pipe(Effect.as({})),
    },
  } as unknown as PrismaService);

const withStore = <A, E>(
  seeded: Omit<Store, "transactions">,
  body: Effect.Effect<A, E, PrismaService>,
) =>
  Effect.gen(function* () {
    const store = yield* Ref.make<Store>({ ...seeded, transactions: 0 });

    const exit = yield* body.pipe(Effect.provide(prismaLayer(store)), Effect.exit);

    return { exit, store: yield* Ref.get(store) };
  });

const OPS_EMAIL = "ops@acme.test";

const codex = (
  accountId: string,
  email: string | null = OPS_EMAIL,
): SpecificsWithoutDBAKeys<"OpenAICodex"> => ({
  accessToken: "codex-access",
  refreshToken: "codex-refresh",
  idToken: null,
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId,
  email,
  scope: null,
  tokenType: "Bearer",
});

const CLAUDE_TEAM_SEAT: SpecificsWithoutDBAKeys<"AnthropicClaudeCode"> = {
  accessToken: "claude-access",
  refreshToken: "claude-refresh",
  expiresAt: new Date("2099-01-01T00:00:00.000Z"),
  accountId: "uuid-1",
  email: "mia@acme.test",
  deviceId: "a".repeat(64),
};

const ACME_TEAM: AccountIdentity = {
  organizationId: Option.some("org-claude-acme"),
  organizationName: Option.some("Acme"),
  kind: Option.some("Organization"),
  planType: Option.some("team"),
  planName: Option.some("Team"),
};

const connectCodex = (accountId: string, email: string | null = OPS_EMAIL) =>
  persistCredentials({
    owner: WORKSPACE,
    connectedByMemberId: ADMIN,
    provider: "OpenAICodex",
    specifics: codex(accountId, email),
    identity: Option.none(),
  });

const connectClaude = (identity: Option.Option<AccountIdentity>) =>
  persistCredentials({
    owner: WORKSPACE,
    connectedByMemberId: ADMIN,
    provider: "AnthropicClaudeCode",
    specifics: CLAUDE_TEAM_SEAT,
    identity,
  });

const workspaceRow = (providerAccountId: string): StoredAccount => ({
  id: `auth_${providerAccountId}`,
  userId: null,
  organizationId: ORGANIZATION_ID,
  connectedByMemberId: null,
  provider: "OpenAICodex",
  providerAccountId,
  accountEmail: OPS_EMAIL,
});

interface PersonalRowOptions {
  readonly userId: string;
  readonly providerAccountId: string;
  readonly accountEmail?: string | null;
  readonly provider?: ModelProvider;
}

const personalRow = ({
  userId,
  providerAccountId,
  accountEmail = OPS_EMAIL,
  provider = "OpenAICodex",
}: PersonalRowOptions): StoredAccount => ({
  id: `auth_${userId}`,
  userId,
  organizationId: null,
  connectedByMemberId: null,
  provider,
  providerAccountId,
  accountEmail,
});

const MIA: StoredMember = {
  userId: "usr_mia",
  organizationId: ORGANIZATION_ID,
  deactivated: false,
  name: "Mia",
};

const MIA_REFUSAL = Exit.fail(new ModelAccountConnectedPersonallyError({ memberName: "Mia" }));

const FULL_WORKSPACE = Array.makeBy(WORKSPACE_MODEL_ACCOUNT_LIMIT, (index) =>
  workspaceRow(`acct-${index}:${OPS_EMAIL}`),
);

const storedKeys = (store: Store) => store.accounts.map((row) => row.providerAccountId);

describe("persistCredentials at workspace scope", () => {
  it.effect("adds a workspace account and records the member who connected it", () =>
    Effect.gen(function* () {
      const { exit, store } = yield* withStore(
        { accounts: [], members: [] },
        connectCodex("acct-new"),
      );

      expect(exit).toStrictEqual(Exit.succeed({ outcome: "Added" }));
      expect(store.accounts).toStrictEqual([
        {
          id: "auth_1",
          userId: null,
          organizationId: ORGANIZATION_ID,
          connectedByMemberId: "mem_admin",
          provider: "OpenAICodex",
          providerAccountId: `acct-new:${OPS_EMAIL}`,
          accountEmail: OPS_EMAIL,
        },
      ]);
      expect(store.transactions).toBe(1);
    }),
  );

  it.effect("refuses an eleventh workspace account", () =>
    Effect.gen(function* () {
      const { exit, store } = yield* withStore(
        { accounts: FULL_WORKSPACE, members: [] },
        connectCodex("acct-new"),
      );

      expect(exit).toStrictEqual(
        Exit.fail(new WorkspaceModelAccountLimitError({ limit: WORKSPACE_MODEL_ACCOUNT_LIMIT })),
      );
      expect(store.accounts).toStrictEqual(FULL_WORKSPACE);
    }),
  );

  it.effect("still reconnects an account the full workspace already owns", () =>
    Effect.gen(function* () {
      const { exit, store } = yield* withStore(
        { accounts: FULL_WORKSPACE, members: [] },
        connectCodex("acct-3"),
      );

      expect(exit).toStrictEqual(Exit.succeed({ outcome: "Updated" }));
      expect(store.accounts).toHaveLength(WORKSPACE_MODEL_ACCOUNT_LIMIT);
    }),
  );

  it.effect("refuses an account a member already connected personally, naming them", () =>
    Effect.gen(function* () {
      const { exit, store } = yield* withStore(
        {
          accounts: [personalRow({ userId: "usr_mia", providerAccountId: "acct-shared" })],
          members: [MIA],
        },
        connectCodex("acct-shared"),
      );

      expect(exit).toStrictEqual(MIA_REFUSAL);
      expect(store.accounts).toHaveLength(1);
    }),
  );

  it.effect("ignores personal connections by deactivated members and other workspaces", () =>
    Effect.gen(function* () {
      const { exit } = yield* withStore(
        {
          accounts: [
            personalRow({ userId: "usr_mia", providerAccountId: "acct-shared" }),
            personalRow({ userId: "usr_ola", providerAccountId: "acct-shared" }),
          ],
          members: [
            { ...MIA, deactivated: true },
            { userId: "usr_ola", organizationId: "org_other", deactivated: false, name: "Ola" },
          ],
        },
        connectCodex("acct-shared"),
      );

      expect(exit).toStrictEqual(Exit.succeed({ outcome: "Added" }));
    }),
  );

  it.effect("treats a Team seat as a different account from the same login's personal plan", () =>
    Effect.gen(function* () {
      const { exit, store } = yield* withStore(
        {
          accounts: [
            personalRow({
              userId: "usr_mia",
              providerAccountId: "uuid-1:org-claude-personal",
              provider: "AnthropicClaudeCode",
            }),
          ],
          members: [MIA],
        },
        connectClaude(Option.some(ACME_TEAM)),
      );

      expect(exit).toStrictEqual(Exit.succeed({ outcome: "Added" }));
      expect(storedKeys(store)).toStrictEqual([
        "uuid-1:org-claude-personal",
        "uuid-1:org-claude-acme",
      ]);
    }),
  );

  it.effect("refuses the Team seat a member already connected personally", () =>
    Effect.gen(function* () {
      const { exit } = yield* withStore(
        {
          accounts: [
            personalRow({
              userId: "usr_mia",
              providerAccountId: "uuid-1:org-claude-acme",
              provider: "AnthropicClaudeCode",
            }),
          ],
          members: [MIA],
        },
        connectClaude(Option.some(ACME_TEAM)),
      );

      expect(exit).toStrictEqual(MIA_REFUSAL);
    }),
  );
});

describe("persistCredentials for Codex seats at workspace scope", () => {
  it.effect("keys a workspace Codex account by its ChatGPT workspace and lowercased login", () =>
    Effect.gen(function* () {
      const { store } = yield* withStore(
        { accounts: [], members: [] },
        connectCodex("acct-new", "Ops@Acme.test"),
      );

      expect(storedKeys(store)).toStrictEqual([`acct-new:${OPS_EMAIL}`]);
    }),
  );

  it.effect("adds a seat of a ChatGPT workspace a member connected with another login", () =>
    Effect.gen(function* () {
      const { exit, store } = yield* withStore(
        {
          accounts: [
            personalRow({
              userId: "usr_mia",
              providerAccountId: "acct-shared",
              accountEmail: "mia@acme.test",
            }),
          ],
          members: [MIA],
        },
        connectCodex("acct-shared"),
      );

      expect(exit).toStrictEqual(Exit.succeed({ outcome: "Added" }));
      expect(storedKeys(store)).toStrictEqual(["acct-shared", `acct-shared:${OPS_EMAIL}`]);
    }),
  );

  it.effect("refuses the same seat whatever the case of its stored login", () =>
    Effect.gen(function* () {
      const { exit } = yield* withStore(
        {
          accounts: [
            personalRow({
              userId: "usr_mia",
              providerAccountId: "acct-shared",
              accountEmail: "OPS@acme.test",
            }),
          ],
          members: [MIA],
        },
        connectCodex("acct-shared"),
      );

      expect(exit).toStrictEqual(MIA_REFUSAL);
    }),
  );

  it.effect("keeps two seats of one ChatGPT workspace as two workspace accounts", () =>
    Effect.gen(function* () {
      const { exit, store } = yield* withStore(
        { accounts: [], members: [] },
        Effect.all([connectCodex("acct-shared"), connectCodex("acct-shared", "mia@acme.test")]),
      );

      expect(exit).toStrictEqual(Exit.succeed([{ outcome: "Added" }, { outcome: "Added" }]));
      expect(storedKeys(store)).toStrictEqual([
        `acct-shared:${OPS_EMAIL}`,
        "acct-shared:mia@acme.test",
      ]);
    }),
  );

  it.effect("keys a seat with no login by its ChatGPT workspace and refuses any seat of it", () =>
    Effect.gen(function* () {
      const added = yield* withStore({ accounts: [], members: [] }, connectCodex("acct-new", null));
      const refused = yield* withStore(
        {
          accounts: [
            personalRow({
              userId: "usr_mia",
              providerAccountId: "acct-shared",
              accountEmail: "mia@acme.test",
            }),
          ],
          members: [MIA],
        },
        connectCodex("acct-shared", null),
      );

      expect(storedKeys(added.store)).toStrictEqual(["acct-new"]);
      expect(refused.exit).toStrictEqual(MIA_REFUSAL);
    }),
  );
});

describe("persistCredentials for Claude keys at workspace scope", () => {
  it.effect("refuses a Team seat a member connected before organizations were known", () =>
    Effect.gen(function* () {
      const { exit } = yield* withStore(
        {
          accounts: [
            personalRow({
              userId: "usr_mia",
              providerAccountId: "uuid-1",
              provider: "AnthropicClaudeCode",
            }),
          ],
          members: [MIA],
        },
        connectClaude(Option.some(ACME_TEAM)),
      );

      expect(exit).toStrictEqual(MIA_REFUSAL);
    }),
  );

  it.effect("checks every organization of the account when its identity is unknown", () =>
    Effect.gen(function* () {
      const { exit } = yield* withStore(
        {
          accounts: [
            personalRow({
              userId: "usr_mia",
              providerAccountId: "uuid-1:org-claude-acme",
              provider: "AnthropicClaudeCode",
            }),
          ],
          members: [MIA],
        },
        connectClaude(Option.none()),
      );

      expect(exit).toStrictEqual(MIA_REFUSAL);
    }),
  );

  it.effect("still connects an account whose identity is unknown under its bare key", () =>
    Effect.gen(function* () {
      const { exit, store } = yield* withStore(
        { accounts: [], members: [MIA] },
        connectClaude(Option.none()),
      );

      expect(exit).toStrictEqual(Exit.succeed({ outcome: "Added" }));
      expect(storedKeys(store)).toStrictEqual(["uuid-1"]);
    }),
  );
});
