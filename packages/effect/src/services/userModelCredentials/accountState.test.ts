import type { ModelAccountKind, ModelProvider } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService, PrismaUniqueConstraintError } from "@reintersect/database";
import { Effect, Layer, Option, Ref, TestClock } from "effect";
import {
  markLimited,
  markRevoked,
  recordIdentity,
  recordUsage,
} from "#services/userModelCredentials/accountState";
import { type AccountIdentity, CredentialOwner, type UsageSnapshot } from "#types/modelAuth";

const definedFields = <A extends object>(value: A) =>
  Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as Partial<A>;

interface AccountRow {
  readonly id: string;
  readonly userId: string | null;
  readonly organizationId: string | null;
  readonly provider: ModelProvider;
  readonly providerAccountId: string;
  readonly accountKind: ModelAccountKind | null;
  readonly organizationName: string | null;
  readonly planType: string | null;
  readonly planName: string | null;
  readonly sessionUsedPercent: number | null;
  readonly sessionResetsAt: Date | null;
  readonly weeklyUsedPercent: number | null;
  readonly weeklyResetsAt: Date | null;
  readonly usingExtraUsage: boolean;
  readonly usageObservedAt: Date | null;
  readonly limitedUntil: Date | null;
  readonly refreshFailedAt: Date | null;
}

interface ObservedClause {
  readonly usageObservedAt: { readonly lt: Date } | null;
}

interface ScopedRow {
  readonly authId: string;
  readonly family: string;
  readonly label: string;
  readonly usedPercent: number | null;
  readonly resetsAt: Date | null;
  readonly limitedUntil: Date | null;
  readonly observedAt: Date;
}

interface ScopedKey {
  readonly authId: string;
  readonly family: string;
}

interface ScopedUpsertArgs {
  readonly where: { readonly authId_family: ScopedKey };
  readonly create: Pick<ScopedRow, "authId" | "family" | "label" | "observedAt"> &
    Partial<ScopedRow>;
  readonly update: Partial<ScopedRow>;
}

interface OwnerClause {
  readonly id: string;
  readonly userId?: string;
  readonly organizationId?: string;
}

interface UpdateManyArgs {
  readonly where: OwnerClause & {
    readonly providerAccountId?: string;
    readonly OR?: ReadonlyArray<ObservedClause>;
  };
  readonly data: Partial<AccountRow>;
}

const OWNER = "usr_owner";

const ACCOUNT_ID = "mca_owned";

const RESETS_AT = new Date("2099-01-01T05:00:00.000Z");

const LIMITED_UNTIL = new Date("2099-01-01T00:00:00.000Z");

const blankRow: AccountRow = {
  id: ACCOUNT_ID,
  userId: OWNER,
  organizationId: null,
  provider: "AnthropicClaudeCode",
  providerAccountId: "uuid-1",
  accountKind: null,
  organizationName: null,
  planType: null,
  planName: null,
  sessionUsedPercent: null,
  sessionResetsAt: null,
  weeklyUsedPercent: null,
  weeklyResetsAt: null,
  usingExtraUsage: false,
  usageObservedAt: null,
  limitedUntil: null,
  refreshFailedAt: null,
};

const observedBefore = (row: AccountRow, { usageObservedAt }: ObservedClause) =>
  usageObservedAt === null
    ? row.usageObservedAt === null
    : row.usageObservedAt !== null && row.usageObservedAt.getTime() < usageObservedAt.lt.getTime();

const ownedRow = (row: AccountRow, { id, userId, organizationId }: OwnerClause) =>
  row.id === id &&
  (userId === undefined ? row.organizationId === organizationId : row.userId === userId);

const matches = (row: AccountRow, where: UpdateManyArgs["where"]) => {
  const { providerAccountId, OR } = where;

  return (
    ownedRow(row, where) &&
    (providerAccountId === undefined || row.providerAccountId === providerAccountId) &&
    (OR === undefined || OR.some((clause) => observedBefore(row, clause)))
  );
};

const accountKey = ({ userId, organizationId, provider, providerAccountId }: AccountRow) =>
  `${userId ?? organizationId}:${provider}:${providerAccountId}`;

const hasDuplicateKey = (rows: ReadonlyArray<AccountRow>) =>
  new Set(rows.map(accountKey)).size < rows.length;

const duplicateKey = new PrismaUniqueConstraintError({
  cause: new Error("P2002") as never,
  operation: "updateMany",
  model: "ThirdPartyModelAuth",
});

const sameScopedKey = (row: ScopedRow, { authId, family }: ScopedKey) =>
  row.authId === authId && row.family === family;

const upsertScoped = (
  stored: ReadonlyArray<ScopedRow>,
  { where: { authId_family: key }, create, update }: ScopedUpsertArgs,
) => {
  const updated = stored.map((row) => (sameScopedKey(row, key) ? { ...row, ...update } : row));

  return stored.some((row) => sameScopedKey(row, key))
    ? updated
    : [...stored, { usedPercent: null, resetsAt: null, limitedUntil: null, ...create }];
};

const updateRows = (stored: ReadonlyArray<AccountRow>, { where, data }: UpdateManyArgs) => ({
  count: stored.filter((row) => matches(row, where)).length,
  updated: stored.map((row) => (matches(row, where) ? { ...row, ...definedFields(data) } : row)),
});

const prismaLayer = (
  rows: Ref.Ref<ReadonlyArray<AccountRow>>,
  scoped: Ref.Ref<ReadonlyArray<ScopedRow>>,
) =>
  Layer.succeed(PrismaService, {
    modelAccountScopedLimit: {
      upsert: (args: ScopedUpsertArgs) =>
        Ref.update(scoped, (stored) => upsertScoped(stored, args)),
    },
    thirdPartyModelAuth: {
      count: ({ where }: { readonly where: OwnerClause }) =>
        Ref.get(rows).pipe(
          Effect.map((stored) => stored.filter((row) => ownedRow(row, where)).length),
        ),
      findFirst: ({ where }: { readonly where: OwnerClause }) =>
        Ref.get(rows).pipe(
          Effect.map((stored) => stored.find((row) => ownedRow(row, where)) ?? null),
        ),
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

const usage = (overrides: Partial<UsageSnapshot>): UsageSnapshot => ({
  session: Option.some({ usedPercent: 40, resetsAt: Option.some(RESETS_AT) }),
  weekly: Option.none(),
  scoped: [],
  usingExtraUsage: false,
  planType: Option.none(),
  ...overrides,
});

interface RunOptions<A, E> {
  readonly accounts: ReadonlyArray<AccountRow>;
  readonly scopedLimits: ReadonlyArray<ScopedRow>;
  readonly body: Effect.Effect<A, E, PrismaService>;
}

const run = <A, E>({ accounts, scopedLimits, body }: RunOptions<A, E>) =>
  Effect.gen(function* () {
    const rows = yield* Ref.make(accounts);
    const scoped = yield* Ref.make(scopedLimits);

    const result = yield* body.pipe(Effect.provide(prismaLayer(rows, scoped)));

    return { result, rows: yield* Ref.get(rows), scoped: yield* Ref.get(scoped) };
  });

const runOnRows = <A, E>(
  seeded: ReadonlyArray<AccountRow>,
  body: Effect.Effect<A, E, PrismaService>,
) => run({ accounts: seeded, scopedLimits: [], body });

interface ScopedRunOptions<A, E> {
  readonly row: AccountRow;
  readonly scopedLimits: ReadonlyArray<ScopedRow>;
  readonly body: Effect.Effect<A, E, PrismaService>;
}

const scopedAfter = <A, E>({ row, scopedLimits, body }: ScopedRunOptions<A, E>) =>
  run({ accounts: [row], scopedLimits, body }).pipe(
    Effect.map(({ rows: [stored = row], scoped }) => ({ stored, scoped })),
  );

const fableUsage = (usedPercent: number) => ({
  family: "fable",
  label: "Fable",
  usedPercent,
  resetsAt: Option.some(RESETS_AT),
});

const fableRow: ScopedRow = {
  authId: ACCOUNT_ID,
  family: "fable",
  label: "Fable",
  usedPercent: 100,
  resetsAt: RESETS_AT,
  limitedUntil: LIMITED_UNTIL,
  observedAt: new Date(0),
};

const runOnRow = <A, E>(row: AccountRow, body: Effect.Effect<A, E, PrismaService>) =>
  runOnRows([row], body).pipe(
    Effect.map(({ result, rows: [stored = row] }) => ({ result, stored })),
  );

const withRow = <A, E>(row: AccountRow, body: Effect.Effect<A, E, PrismaService>) =>
  runOnRow(row, body).pipe(Effect.map(({ stored }) => stored));

const identity = (overrides: Partial<AccountIdentity>): AccountIdentity => ({
  organizationId: Option.none(),
  organizationName: Option.none(),
  kind: Option.none(),
  planType: Option.none(),
  planName: Option.none(),
  ...overrides,
});

describe("recordUsage", () => {
  it.effect("writes both windows, the extra usage flag, the plan and the observation time", () =>
    Effect.gen(function* () {
      const stored = yield* withRow(
        { ...blankRow, weeklyUsedPercent: 80, weeklyResetsAt: RESETS_AT },
        recordUsage({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          usage: usage({ usingExtraUsage: true, planType: Option.some("max") }),
          clearsLimit: false,
          throttled: true,
        }),
      );

      expect(stored).toStrictEqual({
        ...blankRow,
        planType: "max",
        sessionUsedPercent: 40,
        sessionResetsAt: RESETS_AT,
        weeklyUsedPercent: null,
        weeklyResetsAt: null,
        usingExtraUsage: true,
        usageObservedAt: new Date(0),
      });
    }),
  );

  it.effect("ignores a second observation inside thirty seconds", () =>
    Effect.gen(function* () {
      const record = (usedPercent: number) =>
        recordUsage({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          usage: usage({ session: Option.some({ usedPercent, resetsAt: Option.none() }) }),
          clearsLimit: false,
          throttled: true,
        });

      const stored = yield* withRow(
        blankRow,
        Effect.gen(function* () {
          yield* record(40);
          yield* TestClock.adjust("29 seconds");
          yield* record(60);
        }),
      );

      const later = yield* withRow(
        stored,
        Effect.gen(function* () {
          yield* TestClock.adjust("2 seconds");
          yield* record(70);
        }),
      );

      expect(stored.sessionUsedPercent).toBe(40);
      expect(stored.usageObservedAt).toStrictEqual(new Date(0));
      expect(later.sessionUsedPercent).toBe(70);
      expect(later.usageObservedAt).toStrictEqual(new Date(31_000));
    }),
  );

  it.effect("writes an unthrottled observation over one taken five seconds earlier", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("40 seconds");

      const recent = { ...blankRow, sessionUsedPercent: 10, usageObservedAt: new Date(35_000) };
      const record = (throttled: boolean) =>
        scopedAfter({
          row: recent,
          scopedLimits: [],
          body: recordUsage({
            owner: CredentialOwner.User({ userId: OWNER }),
            accountId: ACCOUNT_ID,
            usage: usage({ scoped: [fableUsage(20)] }),
            clearsLimit: false,
            throttled,
          }),
        });

      const written = yield* record(false);
      const skipped = yield* record(true);

      expect(written.stored.sessionUsedPercent).toBe(40);
      expect(written.stored.usageObservedAt).toStrictEqual(new Date(40_000));
      expect(written.scoped).toStrictEqual([
        { ...fableRow, usedPercent: 20, limitedUntil: null, observedAt: new Date(40_000) },
      ]);
      expect(skipped.stored).toStrictEqual(recent);
      expect(skipped.scoped).toStrictEqual([]);
    }),
  );

  it.effect("keeps the known plan when the observation carries none", () =>
    Effect.gen(function* () {
      const stored = yield* withRow(
        { ...blankRow, planType: "pro" },
        recordUsage({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          usage: usage({}),
          clearsLimit: false,
          throttled: true,
        }),
      );

      expect(stored.planType).toBe("pro");
    }),
  );

  it.effect("clears a limit only when the observation says the account recovered", () =>
    Effect.gen(function* () {
      const limited = { ...blankRow, limitedUntil: LIMITED_UNTIL };

      const kept = yield* withRow(
        limited,
        recordUsage({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          usage: usage({}),
          clearsLimit: false,
          throttled: true,
        }),
      );
      const cleared = yield* withRow(
        limited,
        recordUsage({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          usage: usage({}),
          clearsLimit: true,
          throttled: true,
        }),
      );

      expect(kept.limitedUntil).toStrictEqual(LIMITED_UNTIL);
      expect(cleared.limitedUntil).toBeNull();
    }),
  );

  it.effect("never writes an account the member does not own", () =>
    Effect.gen(function* () {
      const stored = yield* withRow(
        blankRow,
        recordUsage({
          owner: CredentialOwner.User({ userId: "usr_intruder" }),
          accountId: ACCOUNT_ID,
          usage: usage({}),
          clearsLimit: true,
          throttled: true,
        }),
      );

      expect(stored).toStrictEqual(blankRow);
    }),
  );

  it.effect("writes one row per model family the observation carries", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("40 seconds");

      const { scoped } = yield* scopedAfter({
        row: blankRow,
        scopedLimits: [],
        body: recordUsage({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          usage: usage({
            scoped: [
              fableUsage(100),
              { family: "opus", label: "Opus", usedPercent: 12, resetsAt: Option.none() },
            ],
          }),
          clearsLimit: false,
          throttled: true,
        }),
      });

      expect(scoped).toStrictEqual([
        { ...fableRow, limitedUntil: null, observedAt: new Date(40_000) },
        {
          authId: ACCOUNT_ID,
          family: "opus",
          label: "Opus",
          usedPercent: 12,
          resetsAt: null,
          limitedUntil: null,
          observedAt: new Date(40_000),
        },
      ]);
    }),
  );

  it.effect("clears a family limit only when the observation says the account recovered", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("40 seconds");

      const record = (clearsLimit: boolean) =>
        scopedAfter({
          row: blankRow,
          scopedLimits: [fableRow],
          body: recordUsage({
            owner: CredentialOwner.User({ userId: OWNER }),
            accountId: ACCOUNT_ID,
            usage: usage({ scoped: [fableUsage(20)] }),
            clearsLimit,
            throttled: true,
          }),
        });

      const kept = yield* record(false);
      const cleared = yield* record(true);

      expect(kept.scoped).toStrictEqual([
        { ...fableRow, usedPercent: 20, observedAt: new Date(40_000) },
      ]);
      expect(cleared.scoped).toStrictEqual([
        { ...fableRow, usedPercent: 20, limitedUntil: null, observedAt: new Date(40_000) },
      ]);
    }),
  );

  it.effect("skips the family rows when the account write is throttled", () =>
    Effect.gen(function* () {
      const { scoped } = yield* scopedAfter({
        row: { ...blankRow, usageObservedAt: new Date(0) },
        scopedLimits: [],
        body: recordUsage({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          usage: usage({ scoped: [fableUsage(100)] }),
          clearsLimit: true,
          throttled: true,
        }),
      });

      expect(scoped).toStrictEqual([]);
    }),
  );

  it.effect("never writes family rows for an account the member does not own", () =>
    Effect.gen(function* () {
      const { scoped } = yield* scopedAfter({
        row: blankRow,
        scopedLimits: [],
        body: recordUsage({
          owner: CredentialOwner.User({ userId: "usr_intruder" }),
          accountId: ACCOUNT_ID,
          usage: usage({ scoped: [fableUsage(100)] }),
          clearsLimit: true,
          throttled: true,
        }),
      });

      expect(scoped).toStrictEqual([]);
    }),
  );
});

describe("markLimited", () => {
  it.effect("limits the owner's account until the given time", () =>
    Effect.gen(function* () {
      const stored = yield* withRow(
        blankRow,
        markLimited({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          until: LIMITED_UNTIL,
          family: Option.none(),
        }),
      );

      expect(stored.limitedUntil).toStrictEqual(LIMITED_UNTIL);
    }),
  );

  it.effect("leaves another member's account alone", () =>
    Effect.gen(function* () {
      const stored = yield* withRow(
        blankRow,
        markLimited({
          owner: CredentialOwner.User({ userId: "usr_intruder" }),
          accountId: ACCOUNT_ID,
          until: LIMITED_UNTIL,
          family: Option.none(),
        }),
      );

      expect(stored).toStrictEqual(blankRow);
    }),
  );
});

describe("markLimited for one model family", () => {
  it.effect("limits only that family on the owner's account", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("5 seconds");

      const { stored, scoped } = yield* scopedAfter({
        row: blankRow,
        scopedLimits: [],
        body: markLimited({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          until: LIMITED_UNTIL,
          family: Option.some("fable"),
        }),
      });

      expect(stored).toStrictEqual(blankRow);
      expect(scoped).toStrictEqual([
        {
          authId: ACCOUNT_ID,
          family: "fable",
          label: "Fable",
          usedPercent: null,
          resetsAt: null,
          limitedUntil: LIMITED_UNTIL,
          observedAt: new Date(5000),
        },
      ]);
    }),
  );

  it.effect("keeps the observed usage of a family it limits", () =>
    Effect.gen(function* () {
      const later = new Date("2099-02-01T00:00:00.000Z");

      const { scoped } = yield* scopedAfter({
        row: blankRow,
        scopedLimits: [fableRow],
        body: markLimited({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          until: later,
          family: Option.some("fable"),
        }),
      });

      expect(scoped).toStrictEqual([{ ...fableRow, limitedUntil: later }]);
    }),
  );

  it.effect("leaves another member's account alone", () =>
    Effect.gen(function* () {
      const { stored, scoped } = yield* scopedAfter({
        row: blankRow,
        scopedLimits: [],
        body: markLimited({
          owner: CredentialOwner.User({ userId: "usr_intruder" }),
          accountId: ACCOUNT_ID,
          until: LIMITED_UNTIL,
          family: Option.some("fable"),
        }),
      });

      expect(stored).toStrictEqual(blankRow);
      expect(scoped).toStrictEqual([]);
    }),
  );
});

describe("markRevoked", () => {
  it.effect("stamps the owner's account as needing reconnection", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("5 seconds");

      const stored = yield* withRow(
        blankRow,
        markRevoked({ owner: CredentialOwner.User({ userId: OWNER }), accountId: ACCOUNT_ID }),
      );

      expect(stored.refreshFailedAt).toStrictEqual(new Date(5000));
    }),
  );

  it.effect("leaves another member's account alone", () =>
    Effect.gen(function* () {
      const stored = yield* withRow(
        blankRow,
        markRevoked({
          owner: CredentialOwner.User({ userId: "usr_intruder" }),
          accountId: ACCOUNT_ID,
        }),
      );

      expect(stored).toStrictEqual(blankRow);
    }),
  );
});

describe("recordIdentity", () => {
  it.effect("writes the kind, organization and plan of the owner's account", () =>
    Effect.gen(function* () {
      const { result, stored } = yield* runOnRow(
        blankRow,
        recordIdentity({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          provider: "AnthropicClaudeCode",
          identity: identity({
            organizationId: Option.some("org-acme"),
            organizationName: Option.some("Acme"),
            kind: Option.some("Organization"),
            planType: Option.some("team"),
            planName: Option.some("Team"),
          }),
        }),
      );

      expect(result).toBe(true);
      expect(stored).toStrictEqual({
        ...blankRow,
        providerAccountId: "uuid-1:org-acme",
        accountKind: "Organization",
        organizationName: "Acme",
        planType: "team",
        planName: "Team",
      });
    }),
  );

  it.effect("keeps known details the provider no longer reports", () =>
    Effect.gen(function* () {
      const known = {
        ...blankRow,
        accountKind: "Personal" as const,
        organizationName: "Personal",
        planType: "max",
        planName: "Max",
      };

      const { result, stored } = yield* runOnRow(
        known,
        recordIdentity({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          provider: "AnthropicClaudeCode",
          identity: identity({ planType: Option.some("max_20x") }),
        }),
      );

      expect(result).toBe(true);
      expect(stored).toStrictEqual({ ...known, planType: "max_20x" });
    }),
  );

  it.effect("writes nothing when the provider reports no details", () =>
    Effect.gen(function* () {
      const { result, stored } = yield* runOnRow(
        blankRow,
        recordIdentity({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          provider: "AnthropicClaudeCode",
          identity: identity({}),
        }),
      );

      expect(result).toBe(false);
      expect(stored).toStrictEqual(blankRow);
    }),
  );

  it.effect("leaves another member's account alone", () =>
    Effect.gen(function* () {
      const { result, stored } = yield* runOnRow(
        blankRow,
        recordIdentity({
          owner: CredentialOwner.User({ userId: "usr_intruder" }),
          accountId: ACCOUNT_ID,
          provider: "AnthropicClaudeCode",
          identity: identity({
            organizationId: Option.some("org-acme"),
            kind: Option.some("Personal"),
          }),
        }),
      );

      expect(result).toBe(false);
      expect(stored).toStrictEqual(blankRow);
    }),
  );

  it.effect("keeps the key when that organization is already connected on another row", () =>
    Effect.gen(function* () {
      const { result, rows } = yield* runOnRows(
        [blankRow, { ...blankRow, id: "mca_other", providerAccountId: "uuid-1:org-acme" }],
        recordIdentity({
          owner: CredentialOwner.User({ userId: OWNER }),
          accountId: ACCOUNT_ID,
          provider: "AnthropicClaudeCode",
          identity: identity({
            organizationId: Option.some("org-acme"),
            organizationName: Option.some("Acme"),
          }),
        }),
      );

      expect(result).toBe(true);
      expect(rows).toStrictEqual([
        { ...blankRow, organizationName: "Acme" },
        { ...blankRow, id: "mca_other", providerAccountId: "uuid-1:org-acme" },
      ]);
    }),
  );

  it.effect("leaves an organization-aware or Codex key as it is", () =>
    Effect.gen(function* () {
      const organization = identity({ organizationId: Option.some("org-new") });

      const { rows } = yield* runOnRows(
        [
          { ...blankRow, providerAccountId: "uuid-1:org-old" },
          { ...blankRow, id: "mca_codex", provider: "OpenAICodex", providerAccountId: "acct-1" },
        ],
        Effect.all([
          recordIdentity({
            owner: CredentialOwner.User({ userId: OWNER }),
            accountId: ACCOUNT_ID,
            provider: "AnthropicClaudeCode",
            identity: organization,
          }),
          recordIdentity({
            owner: CredentialOwner.User({ userId: OWNER }),
            accountId: "mca_codex",
            provider: "OpenAICodex",
            identity: organization,
          }),
        ]),
      );

      expect(rows.map((row) => row.providerAccountId)).toStrictEqual(["uuid-1:org-old", "acct-1"]);
    }),
  );
});

describe("workspace account state", () => {
  const WORKSPACE = CredentialOwner.Workspace({ organizationId: "org_acme" });
  const workspaceRow: AccountRow = { ...blankRow, userId: null, organizationId: "org_acme" };

  it.effect("records usage, limits and revocation on a workspace account by its id", () =>
    Effect.gen(function* () {
      yield* TestClock.adjust("5 seconds");

      const stored = yield* withRow(
        workspaceRow,
        Effect.all([
          recordUsage({
            owner: WORKSPACE,
            accountId: ACCOUNT_ID,
            usage: usage({}),
            clearsLimit: false,
            throttled: true,
          }),
          markLimited({
            owner: WORKSPACE,
            accountId: ACCOUNT_ID,
            until: LIMITED_UNTIL,
            family: Option.none(),
          }),
          markRevoked({ owner: WORKSPACE, accountId: ACCOUNT_ID }),
        ]),
      );

      expect(stored).toMatchObject({
        sessionUsedPercent: 40,
        limitedUntil: LIMITED_UNTIL,
        refreshFailedAt: new Date(5000),
      });
    }),
  );

  it.effect("never lets a member's owner touch a workspace account", () =>
    Effect.gen(function* () {
      const stored = yield* withRow(
        workspaceRow,
        markRevoked({ owner: CredentialOwner.User({ userId: OWNER }), accountId: ACCOUNT_ID }),
      );

      expect(stored).toStrictEqual(workspaceRow);
    }),
  );

  it.effect("never lets a workspace owner touch a member's account", () =>
    Effect.gen(function* () {
      const stored = yield* withRow(
        blankRow,
        markRevoked({ owner: WORKSPACE, accountId: ACCOUNT_ID }),
      );

      expect(stored).toStrictEqual(blankRow);
    }),
  );
});
