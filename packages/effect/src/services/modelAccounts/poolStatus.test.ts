import { describe, expect, it } from "@effect/vitest";
import { type ModelProvider, PrismaService } from "@reintersect/database";
import { Array, Effect, Layer } from "effect";
import { refreshWorkspacePoolStatus } from "#services/modelAccounts/poolStatus";

const ORGANIZATION_ID = "org_acme";
const PAST = new Date("2026-10-22T11:00:00Z");
const FUTURE = new Date("2026-10-22T14:00:00Z");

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

interface StatusRow {
  readonly claudeUsable: boolean;
  readonly codexUsable: boolean;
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

interface UpsertArgs {
  readonly where: { readonly organizationId: string };
  readonly create: StatusRow & { readonly organizationId: string };
  readonly update: StatusRow;
}

interface FixtureOptions {
  readonly auths?: readonly AuthRow[];
  readonly shares?: readonly ShareRow[];
  readonly stored?: StatusRow | null;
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

const shareRow = (auth: AuthRow, deactivated = false): ShareRow => ({
  organizationId: ORGANIZATION_ID,
  reservePercent: 50,
  createdAt: new Date("2026-02-01T00:00:00Z"),
  sharedByMember: { userId: auth.userId ?? "nobody", organizationId: ORGANIZATION_ID, deactivated },
  auth,
});

const healthy = (auth: AuthRow, { provider, refreshFailedAt }: HealthyFilter) =>
  (provider === undefined || auth.provider === provider) &&
  auth.refreshFailedAt === refreshFailedAt;

const fixture = ({ auths = [], shares = [], stored = null }: FixtureOptions) => {
  const upserts: UpsertArgs[] = [];

  const layer = Layer.succeed(PrismaService, {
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
    workspaceModelPoolStatus: {
      findUnique: () => Effect.succeed(stored),
      upsert: (args: UpsertArgs) =>
        Effect.sync(() => {
          upserts.push(args);

          return { organizationId: args.where.organizationId, ...args.update };
        }),
    },
  } as unknown as PrismaService);

  return { layer, upserts };
};

describe("refreshWorkspacePoolStatus", () => {
  it.effect("marks a provider usable when the workspace owns an account for it", () => {
    const { layer, upserts } = fixture({ auths: [authRow("team")] });

    return Effect.gen(function* () {
      const status = yield* refreshWorkspacePoolStatus(ORGANIZATION_ID);

      expect(status).toStrictEqual({ claudeUsable: true, codexUsable: false, changed: true });
      expect(upserts).toStrictEqual([
        {
          where: { organizationId: ORGANIZATION_ID },
          create: { organizationId: ORGANIZATION_ID, claudeUsable: true, codexUsable: false },
          update: { claudeUsable: true, codexUsable: false },
        },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("marks a provider usable when a member shared an account for it", () => {
    const { layer, upserts } = fixture({
      shares: [shareRow(personalAuth("mia", "usr_mia", { provider: "OpenAICodex" }))],
    });

    return Effect.gen(function* () {
      const status = yield* refreshWorkspacePoolStatus(ORGANIZATION_ID);

      expect(status).toStrictEqual({ claudeUsable: false, codexUsable: true, changed: true });
      expect(Array.map(upserts, ({ update }) => update)).toStrictEqual([
        { claudeUsable: false, codexUsable: true },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("still counts an account that is only limited for now", () => {
    const { layer } = fixture({ auths: [authRow("busy", { limitedUntil: FUTURE })] });

    return Effect.gen(function* () {
      const status = yield* refreshWorkspacePoolStatus(ORGANIZATION_ID);

      expect(status.claudeUsable).toBe(true);
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves out accounts whose refresh failed", () => {
    const { layer, upserts } = fixture({
      auths: [authRow("lapsed", { refreshFailedAt: PAST })],
      shares: [
        shareRow(
          personalAuth("lapsed-share", "usr_ola", {
            provider: "OpenAICodex",
            refreshFailedAt: PAST,
          }),
        ),
      ],
      stored: { claudeUsable: true, codexUsable: true },
    });

    return Effect.gen(function* () {
      const status = yield* refreshWorkspacePoolStatus(ORGANIZATION_ID);

      expect(status).toStrictEqual({ claudeUsable: false, codexUsable: false, changed: true });
      expect(Array.map(upserts, ({ update }) => update)).toStrictEqual([
        { claudeUsable: false, codexUsable: false },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves out accounts shared by a member who was deactivated", () => {
    const { layer, upserts } = fixture({
      shares: [shareRow(personalAuth("gone", "usr_gone"), true)],
      stored: { claudeUsable: true, codexUsable: false },
    });

    return Effect.gen(function* () {
      const status = yield* refreshWorkspacePoolStatus(ORGANIZATION_ID);

      expect(status).toStrictEqual({ claudeUsable: false, codexUsable: false, changed: true });
      expect(Array.map(upserts, ({ update }) => update)).toStrictEqual([
        { claudeUsable: false, codexUsable: false },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips the write when the stored status already matches", () => {
    const { layer, upserts } = fixture({
      auths: [authRow("team"), authRow("codex", { provider: "OpenAICodex" })],
      stored: { claudeUsable: true, codexUsable: true },
    });

    return Effect.gen(function* () {
      const status = yield* refreshWorkspacePoolStatus(ORGANIZATION_ID);

      expect(status).toStrictEqual({ claudeUsable: true, codexUsable: true, changed: false });
      expect(upserts).toStrictEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("writes no row for a workspace that never had a usable account", () => {
    const { layer, upserts } = fixture({ auths: [authRow("lapsed", { refreshFailedAt: PAST })] });

    return Effect.gen(function* () {
      const status = yield* refreshWorkspacePoolStatus(ORGANIZATION_ID);

      expect(status.changed).toBe(false);
      expect(upserts).toStrictEqual([]);
    }).pipe(Effect.provide(layer));
  });
});
