import type { ModelAccountKind, ModelProvider } from "@reintersect/database";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer, Option, Ref } from "effect";
import { listAccounts } from "#services/userModelCredentials/listAccounts";
import { CredentialOwner } from "#types/modelAuth";

const CREATED_AT = new Date("2026-09-01T00:00:00.000Z");

const PASSED_RESET = new Date("2026-09-01T05:00:00.000Z");

interface ScopedLimitRow {
  readonly family: string;
  readonly label: string;
  readonly usedPercent: number | null;
  readonly resetsAt: Date | null;
  readonly limitedUntil: Date | null;
}

interface AccountRow {
  readonly id: string;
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
  readonly accountKind: ModelAccountKind | null;
  readonly scopedLimits: ReadonlyArray<ScopedLimitRow>;
}

const blankRow: AccountRow = {
  id: "mca_blank",
  provider: "AnthropicClaudeCode",
  createdAt: CREATED_AT,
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
};

const prismaLayer = (rows: ReadonlyArray<AccountRow>, calls: Ref.Ref<ReadonlyArray<unknown>>) =>
  Layer.succeed(PrismaService, {
    thirdPartyModelAuth: {
      findMany: (args: unknown) =>
        Ref.update(calls, (seen) => [...seen, args]).pipe(Effect.as(rows)),
    },
  } as unknown as PrismaService);

const MEMBER = CredentialOwner.User({ userId: "usr_1" });

const listed = (rows: ReadonlyArray<AccountRow>, owner: CredentialOwner = MEMBER) =>
  Effect.gen(function* () {
    const calls = yield* Ref.make<ReadonlyArray<unknown>>([]);

    const accounts = yield* listAccounts({
      owner,
      credentialsType: "AnthropicClaudeCode",
    }).pipe(Effect.provide(prismaLayer(rows, calls)));

    return { accounts, calls: yield* Ref.get(calls) };
  });

describe("listAccounts", () => {
  it.effect("asks for the member's accounts of one provider, oldest first", () =>
    Effect.gen(function* () {
      const { accounts, calls } = yield* listed([
        { ...blankRow, id: "mca_older" },
        { ...blankRow, id: "mca_newer" },
      ]);

      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        where: { userId: "usr_1", provider: "AnthropicClaudeCode" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { scopedLimits: { orderBy: { family: "asc" } } },
      });
      expect(accounts.map((account) => account.id)).toStrictEqual(["mca_older", "mca_newer"]);
    }),
  );

  it.effect("maps empty columns to absent values", () =>
    Effect.gen(function* () {
      const { accounts } = yield* listed([{ ...blankRow, sessionResetsAt: PASSED_RESET }]);

      expect(accounts).toStrictEqual([
        {
          id: "mca_blank",
          provider: "AnthropicClaudeCode",
          createdAt: CREATED_AT,
          refreshFailedAt: Option.none(),
          limitedUntil: Option.none(),
          session: Option.none(),
          weekly: Option.none(),
          usingExtraUsage: false,
          usageObservedAt: Option.none(),
          kind: Option.none(),
          scoped: [],
        },
      ]);
    }),
  );

  it.effect("keeps observed usage exactly as stored, even past its reset", () =>
    Effect.gen(function* () {
      const observedAt = new Date("2026-09-01T01:00:00.000Z");
      const limitedUntil = new Date("2026-09-02T00:00:00.000Z");

      const { accounts } = yield* listed([
        {
          ...blankRow,
          refreshFailedAt: observedAt,
          limitedUntil,
          sessionUsedPercent: 97.5,
          sessionResetsAt: PASSED_RESET,
          weeklyUsedPercent: 12,
          usingExtraUsage: true,
          usageObservedAt: observedAt,
        },
      ]);

      expect(accounts[0]).toStrictEqual({
        id: "mca_blank",
        provider: "AnthropicClaudeCode",
        createdAt: CREATED_AT,
        refreshFailedAt: Option.some(observedAt),
        limitedUntil: Option.some(limitedUntil),
        session: Option.some({ usedPercent: 97.5, resetsAt: Option.some(PASSED_RESET) }),
        weekly: Option.some({ usedPercent: 12, resetsAt: Option.none() }),
        usingExtraUsage: true,
        usageObservedAt: Option.some(observedAt),
        kind: Option.none(),
        scoped: [],
      });
    }),
  );

  it.effect("reads whether each account is personal or belongs to an organization", () =>
    Effect.gen(function* () {
      const { accounts } = yield* listed([
        { ...blankRow, id: "mca_personal", accountKind: "Personal" },
        { ...blankRow, id: "mca_team", accountKind: "Organization" },
      ]);

      expect(accounts.map((account) => account.kind)).toStrictEqual([
        Option.some("Personal"),
        Option.some("Organization"),
      ]);
    }),
  );

  it.effect("reads each model family limit of an account", () =>
    Effect.gen(function* () {
      const resetsAt = new Date("2026-09-08T00:00:00.000Z");
      const limitedUntil = new Date("2026-09-07T00:00:00.000Z");

      const { accounts } = yield* listed([
        {
          ...blankRow,
          scopedLimits: [
            { family: "fable", label: "Fable", usedPercent: 100, resetsAt, limitedUntil },
            {
              family: "opus",
              label: "Opus",
              usedPercent: null,
              resetsAt: null,
              limitedUntil: null,
            },
          ],
        },
      ]);

      expect(accounts[0]?.scoped).toStrictEqual([
        {
          family: "fable",
          label: "Fable",
          usedPercent: Option.some(100),
          resetsAt: Option.some(resetsAt),
          limitedUntil: Option.some(limitedUntil),
        },
        {
          family: "opus",
          label: "Opus",
          usedPercent: Option.none(),
          resetsAt: Option.none(),
          limitedUntil: Option.none(),
        },
      ]);
    }),
  );

  it.effect("scopes a member's list to their own rows, so workspace accounts never match", () =>
    Effect.gen(function* () {
      const { calls } = yield* listed([blankRow]);

      expect((calls[0] as { readonly where: object }).where).toStrictEqual({
        userId: "usr_1",
        provider: "AnthropicClaudeCode",
      });
    }),
  );

  it.effect("scopes a workspace list to the workspace's own rows", () =>
    Effect.gen(function* () {
      const { calls } = yield* listed(
        [blankRow],
        CredentialOwner.Workspace({ organizationId: "org_1" }),
      );

      expect((calls[0] as { readonly where: object }).where).toStrictEqual({
        organizationId: "org_1",
        provider: "AnthropicClaudeCode",
      });
    }),
  );
});
