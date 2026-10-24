import type { WorkspacePoolEntry } from "#services/modelAccounts/types";
import type { ModelAccount } from "#types/modelAuth";
import { describe, expect, it } from "@effect/vitest";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Layer, Option, TestClock } from "effect";
import {
  rankPoolAccounts,
  readWorkspacePool,
  selectPoolAccounts,
} from "#services/modelAccounts/workspacePool";
import { CredentialOwner } from "#types/modelAuth";

const NOW = new Date("2026-10-22T12:00:00Z");
const PAST = new Date("2026-10-22T11:00:00Z");
const FUTURE = new Date("2026-10-22T14:00:00Z");
const ORGANIZATION_ID = "org_acme";
const WORKSPACE = CredentialOwner.Workspace({ organizationId: ORGANIZATION_ID });

const BASE_ACCOUNT: ModelAccount = {
  id: "account",
  provider: "AnthropicClaudeCode",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  refreshFailedAt: Option.none(),
  limitedUntil: Option.none(),
  session: Option.none(),
  weekly: Option.none(),
  usingExtraUsage: false,
  usageObservedAt: Option.none(),
  kind: Option.none(),
  scoped: [],
};

const usage = (usedPercent: number) => Option.some({ usedPercent, resetsAt: Option.some(FUTURE) });

const owned = (id: string, overrides?: Partial<ModelAccount>): WorkspacePoolEntry => ({
  owner: WORKSPACE,
  kind: "workspace",
  authId: id,
  provider: "AnthropicClaudeCode",
  reservePercent: Option.none(),
  account: { ...BASE_ACCOUNT, id, ...overrides },
});

interface SharedOptions {
  readonly id: string;
  readonly userId: string;
  readonly reservePercent: number;
  readonly overrides?: Partial<ModelAccount>;
}

const shared = ({ id, userId, reservePercent, overrides }: SharedOptions): WorkspacePoolEntry => ({
  owner: CredentialOwner.User({ userId }),
  kind: "shared",
  authId: id,
  provider: "AnthropicClaudeCode",
  reservePercent: Option.some(reservePercent),
  account: { ...BASE_ACCOUNT, id, ...overrides },
});

const rank = (entries: readonly WorkspacePoolEntry[]) =>
  Array.map(
    rankPoolAccounts({ entries, now: NOW, family: Option.none(), exclude: HashSet.empty() }),
    ({ accountId, kind }) => ({ accountId, kind }),
  );

const pick = (entries: readonly WorkspacePoolEntry[]) => Array.head(rank(entries));

describe("rankPoolAccounts", () => {
  it("ranks every usable account, workspace accounts first, each by headroom", () => {
    expect(
      rank([
        shared({ id: "mia", userId: "usr_mia", reservePercent: 25 }),
        owned("busy", { session: usage(70) }),
        owned("limited", { limitedUntil: Option.some(FUTURE) }),
        shared({
          id: "ola",
          userId: "usr_ola",
          reservePercent: 25,
          overrides: { session: usage(40) },
        }),
        owned("idle", { session: usage(10) }),
      ]),
    ).toStrictEqual([
      { accountId: "idle", kind: "workspace" },
      { accountId: "busy", kind: "workspace" },
      { accountId: "mia", kind: "shared" },
      { accountId: "ola", kind: "shared" },
    ]);
  });

  it("prefers the workspace account with the most headroom", () => {
    expect(
      pick([
        shared({ id: "mia", userId: "usr_mia", reservePercent: 25 }),
        owned("busy", { session: usage(70) }),
        owned("idle", { session: usage(10) }),
      ]),
    ).toStrictEqual(Option.some({ accountId: "idle", kind: "workspace" }));
  });

  it("uses a shared account only when no workspace account has headroom", () => {
    expect(
      pick([
        owned("limited", { limitedUntil: Option.some(FUTURE) }),
        owned("exhausted", { weekly: usage(100) }),
        shared({
          id: "mia",
          userId: "usr_mia",
          reservePercent: 50,
          overrides: { session: usage(30) },
        }),
      ]),
    ).toStrictEqual(Option.some({ accountId: "mia", kind: "shared" }));
  });

  it("returns the sharer as the owner of a shared account", () => {
    const ranked = rankPoolAccounts({
      entries: [shared({ id: "mia", userId: "usr_mia", reservePercent: 50 })],
      now: NOW,
      family: Option.none(),
      exclude: HashSet.empty(),
    });

    expect(Array.map(ranked, ({ owner }) => owner)).toStrictEqual([
      CredentialOwner.User({ userId: "usr_mia" }),
    ]);
  });

  it("keeps the part of a shared account its owner reserved for themselves", () => {
    expect(
      pick([
        shared({
          id: "half-kept",
          userId: "usr_a",
          reservePercent: 50,
          overrides: { session: usage(50) },
        }),
        shared({
          id: "weekly-kept",
          userId: "usr_b",
          reservePercent: 25,
          overrides: { weekly: usage(80) },
        }),
      ]),
    ).toStrictEqual(Option.none());
    expect(
      pick([
        shared({
          id: "half-kept",
          userId: "usr_a",
          reservePercent: 50,
          overrides: { session: usage(50) },
        }),
        shared({
          id: "room-left",
          userId: "usr_b",
          reservePercent: 75,
          overrides: { session: usage(20) },
        }),
      ]),
    ).toStrictEqual(Option.some({ accountId: "room-left", kind: "shared" }));
  });

  it("never spends a sharer's extra usage", () => {
    expect(
      pick([
        shared({
          id: "overage",
          userId: "usr_a",
          reservePercent: 25,
          overrides: { usingExtraUsage: true },
        }),
      ]),
    ).toStrictEqual(Option.none());
  });

  it("skips limited shared accounts and accounts the turn already tried", () => {
    const entries = [
      owned("tried"),
      shared({
        id: "limited",
        userId: "usr_a",
        reservePercent: 25,
        overrides: { limitedUntil: Option.some(FUTURE) },
      }),
      shared({ id: "ready", userId: "usr_b", reservePercent: 25 }),
    ];

    const ranked = rankPoolAccounts({
      entries,
      now: NOW,
      family: Option.none(),
      exclude: HashSet.make("tried"),
    });

    expect(Array.map(ranked, ({ accountId }) => accountId)).toStrictEqual(["ready"]);
  });
});

interface AuthRow {
  readonly id: string;
  readonly userId: string | null;
  readonly organizationId: string | null;
  readonly provider: ModelProvider;
  readonly createdAt: Date;
  readonly refreshFailedAt: Date | null;
  readonly limitedUntil: Date | null;
  readonly sessionUsedPercent: number | null;
  readonly sessionResetsAt: Date | null;
  readonly weeklyUsedPercent: number | null;
  readonly weeklyResetsAt: Date | null;
  readonly usingExtraUsage: boolean;
  readonly usageObservedAt: Date | null;
  readonly accountKind: null;
  readonly scopedLimits: readonly never[];
}

interface ShareRow {
  readonly organizationId: string;
  readonly reservePercent: number;
  readonly createdAt: Date;
  readonly sharedByMember: {
    readonly userId: string;
    readonly organizationId: string;
    readonly deactivated: boolean;
  };
  readonly auth: AuthRow;
}

interface HealthyFilter {
  readonly provider?: ModelProvider;
  readonly refreshFailedAt: null;
}

interface OwnedArgs {
  readonly where: HealthyFilter & { readonly organizationId: string };
}

interface ShareArgs {
  readonly where: {
    readonly organizationId: string;
    readonly sharedByMember: { readonly organizationId: string; readonly deactivated: boolean };
    readonly auth: HealthyFilter;
  };
}

const authRow = (id: string, overrides?: Partial<AuthRow>): AuthRow => ({
  id,
  userId: null,
  organizationId: ORGANIZATION_ID,
  provider: "AnthropicClaudeCode",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  refreshFailedAt: null,
  limitedUntil: null,
  sessionUsedPercent: null,
  sessionResetsAt: null,
  weeklyUsedPercent: null,
  weeklyResetsAt: null,
  usingExtraUsage: false,
  usageObservedAt: null,
  accountKind: null,
  scopedLimits: [],
  ...overrides,
});

const personalAuth = (id: string, userId: string, overrides?: Partial<AuthRow>) =>
  authRow(id, { userId, organizationId: null, ...overrides });

const shareRow = (auth: AuthRow, overrides?: Partial<ShareRow>): ShareRow => ({
  organizationId: ORGANIZATION_ID,
  reservePercent: 50,
  createdAt: new Date("2026-02-01T00:00:00Z"),
  sharedByMember: {
    userId: auth.userId ?? "nobody",
    organizationId: ORGANIZATION_ID,
    deactivated: false,
  },
  auth,
  ...overrides,
});

const healthy = (auth: AuthRow, { provider, refreshFailedAt }: HealthyFilter) =>
  (provider === undefined || auth.provider === provider) &&
  auth.refreshFailedAt === refreshFailedAt;

const poolLayer = (auths: readonly AuthRow[], shares: readonly ShareRow[]) =>
  Layer.succeed(PrismaService, {
    thirdPartyModelAuth: {
      findMany: ({ where }: OwnedArgs) =>
        Effect.succeed(
          Array.filter(
            auths,
            (auth) => auth.organizationId === where.organizationId && healthy(auth, where),
          ),
        ),
    },
    workspaceModelShare: {
      findMany: ({ where }: ShareArgs) =>
        Effect.succeed(
          Array.filter(
            shares,
            (share) =>
              share.organizationId === where.organizationId &&
              share.sharedByMember.organizationId === where.sharedByMember.organizationId &&
              share.sharedByMember.deactivated === where.sharedByMember.deactivated &&
              healthy(share.auth, where.auth),
          ),
        ),
    },
  } as unknown as PrismaService);

describe("readWorkspacePool", () => {
  it.effect("reads workspace accounts and the accounts active members shared in", () =>
    Effect.gen(function* () {
      const pool = yield* readWorkspacePool({
        organizationId: ORGANIZATION_ID,
        provider: "AnthropicClaudeCode",
      }).pipe(
        Effect.provide(
          poolLayer(
            [
              authRow("team"),
              authRow("lapsed", { refreshFailedAt: PAST }),
              authRow("codex", { provider: "OpenAICodex" }),
            ],
            [
              shareRow(personalAuth("mia", "usr_mia"), { reservePercent: 25 }),
              shareRow(personalAuth("gone", "usr_gone"), {
                sharedByMember: {
                  userId: "usr_gone",
                  organizationId: ORGANIZATION_ID,
                  deactivated: true,
                },
              }),
              shareRow(personalAuth("lapsed-share", "usr_ola", { refreshFailedAt: PAST })),
              shareRow(personalAuth("not-theirs", "usr_owner"), {
                sharedByMember: {
                  userId: "usr_someone_else",
                  organizationId: ORGANIZATION_ID,
                  deactivated: false,
                },
              }),
            ],
          ),
        ),
      );

      expect(
        Array.map(pool, ({ owner, kind, authId, reservePercent }) => ({
          owner,
          kind,
          authId,
          reservePercent,
        })),
      ).toStrictEqual([
        { owner: WORKSPACE, kind: "workspace", authId: "team", reservePercent: Option.none() },
        {
          owner: CredentialOwner.User({ userId: "usr_mia" }),
          kind: "shared",
          authId: "mia",
          reservePercent: Option.some(25),
        },
      ]);
    }),
  );
});

describe("selectPoolAccounts", () => {
  it.effect("offers a shared account only after every workspace account is used up", () =>
    Effect.gen(function* () {
      yield* TestClock.setTime(NOW.getTime());

      const selected = yield* selectPoolAccounts({
        organizationId: ORGANIZATION_ID,
        provider: "AnthropicClaudeCode",
        family: Option.none(),
      }).pipe(
        Effect.provide(
          poolLayer(
            [authRow("team", { limitedUntil: FUTURE })],
            [shareRow(personalAuth("mia", "usr_mia"), { reservePercent: 25 })],
          ),
        ),
      );

      expect(selected).toStrictEqual([
        {
          owner: CredentialOwner.User({ userId: "usr_mia" }),
          accountId: "mia",
          kind: "shared",
        },
      ]);
    }),
  );

  it.effect("finds nothing in an empty pool", () =>
    Effect.gen(function* () {
      const selected = yield* selectPoolAccounts({
        organizationId: ORGANIZATION_ID,
        provider: "OpenAICodex",
        family: Option.none(),
      }).pipe(Effect.provide(poolLayer([], [])));

      expect(selected).toStrictEqual([]);
    }),
  );
});
