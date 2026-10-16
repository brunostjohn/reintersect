import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  isSealedSecret,
  openIntegrationSecrets,
  sealIntegrationSecrets,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer, Order, pipe, Ref } from "effect";
import { backfillIntegrationSecrets } from "#backfills/integrationSecrets";

interface StoredRow {
  readonly id: string;
  readonly ownerId: string;
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly webhookSecret?: string | null;
}

interface FindManyArgs {
  readonly where: { readonly id?: { readonly gt: string } };
  readonly take: number;
}

interface UpdateManyArgs {
  readonly where: { readonly id: string } & Partial<Record<string, string | null>>;
  readonly data: Partial<Record<string, string | null>>;
}

type Table = Ref.Ref<ReadonlyArray<StoredRow>>;

interface Tables {
  readonly workspaceGithub: Table;
  readonly workspaceLinear: Table;
  readonly workspaceGranola: Table;
  readonly memberGithub: Table;
  readonly memberLinear: Table;
}

const byId = Order.mapInput(Order.string, (row: StoredRow) => row.id);

const matches = (row: StoredRow, where: UpdateManyArgs["where"]) =>
  Object.entries(where).every(([field, value]) =>
    Object.entries(row).some(([key, stored]) => key === field && stored === value),
  );

const delegate = (rows: Table, raced: ReadonlyArray<string>) => ({
  findMany: ({ where, take }: FindManyArgs) =>
    Ref.get(rows).pipe(
      Effect.map((all) =>
        pipe(
          Array.sort(all, byId),
          Array.filter((row) => where.id === undefined || row.id > where.id.gt),
          Array.take(take),
          Array.map((row) => ({
            ...row,
            integration: { organizationId: row.ownerId },
            connection: { memberId: row.ownerId },
          })),
        ),
      ),
    ),
  updateMany: ({ where, data }: UpdateManyArgs) =>
    Ref.modify(rows, (all) => {
      const hit = !raced.includes(where.id) && all.some((row) => matches(row, where));
      const next = all.map((row) => (hit && row.id === where.id ? { ...row, ...data } : row));

      return [{ count: hit ? 1 : 0 }, next];
    }),
});

const prismaLayer = (tables: Tables, raced: ReadonlyArray<string> = []) =>
  Layer.succeed(PrismaService, {
    workspaceGithubIntegrationAuth: delegate(tables.workspaceGithub, raced),
    workspaceLinearIntegrationAuth: delegate(tables.workspaceLinear, raced),
    workspaceGranolaIntegrationAuth: delegate(tables.workspaceGranola, raced),
    githubIntegrationAuth: delegate(tables.memberGithub, raced),
    linearIntegrationAuth: delegate(tables.memberLinear, raced),
  } as never);

const makeTables = Effect.gen(function* () {
  const alreadySealed = yield* sealIntegrationSecrets(
    { tier: "workspace", ownerId: "org_sealed", provider: "Github" },
    { accessToken: "ghs_sealed" },
  );

  return {
    workspaceGithub: yield* Ref.make<ReadonlyArray<StoredRow>>([
      { id: "wg_1", ownerId: "org_1", accessToken: "ghs_plain" },
      { id: "wg_2", ownerId: "org_sealed", accessToken: alreadySealed.accessToken },
    ]),
    workspaceLinear: yield* Ref.make<ReadonlyArray<StoredRow>>([
      { id: "wl_1", ownerId: "org_1", accessToken: "lin_access", refreshToken: "lin_refresh" },
    ]),
    workspaceGranola: yield* Ref.make<ReadonlyArray<StoredRow>>([
      { id: "wn_1", ownerId: "org_1", accessToken: "grn_key", webhookSecret: "whsec_1" },
      { id: "wn_2", ownerId: "org_2", accessToken: "grn_other", webhookSecret: null },
    ]),
    memberGithub: yield* Ref.make<ReadonlyArray<StoredRow>>(
      Array.makeBy(101, (index) => ({
        id: `mg_${String(index).padStart(3, "0")}`,
        ownerId: `member_${index}`,
        accessToken: `ghu_${index}`,
        refreshToken: `ghr_${index}`,
      })),
    ),
    memberLinear: yield* Ref.make<ReadonlyArray<StoredRow>>([]),
  };
}).pipe(Effect.provide(AppSecretsEncryptionTestLayer));

describe("backfillIntegrationSecrets", () => {
  it.effect("only reports plaintext secrets on a dry run", () =>
    Effect.gen(function* () {
      const tables = yield* makeTables;
      const before = yield* Ref.get(tables.workspaceGithub);

      const result = yield* backfillIntegrationSecrets({ apply: false }).pipe(
        Effect.provide(Layer.merge(prismaLayer(tables), AppSecretsEncryptionTestLayer)),
      );

      expect(result.workspaceGithub).toEqual({ scanned: 2, plaintext: 1, sealed: 0, raced: 0 });
      expect(result.memberGithub).toEqual({ scanned: 101, plaintext: 101, sealed: 0, raced: 0 });
      expect(yield* Ref.get(tables.workspaceGithub)).toEqual(before);
    }),
  );

  it.effect("seals plaintext secrets under their owner and leaves sealed ones alone", () =>
    Effect.gen(function* () {
      const tables = yield* makeTables;
      const [, sealedBefore] = yield* Ref.get(tables.workspaceGithub);

      const result = yield* backfillIntegrationSecrets({ apply: true }).pipe(
        Effect.provide(Layer.merge(prismaLayer(tables), AppSecretsEncryptionTestLayer)),
      );

      const [github, sealedAfter] = yield* Ref.get(tables.workspaceGithub);
      const [granola, granolaWithoutHook] = yield* Ref.get(tables.workspaceGranola);
      const members = yield* Ref.get(tables.memberGithub);

      const openedGranola = yield* openIntegrationSecrets(
        { tier: "workspace", ownerId: "org_1", provider: "Granola" },
        { accessToken: granola?.accessToken, webhookSecret: granola?.webhookSecret },
      );
      const openedMember = yield* openIntegrationSecrets(
        { tier: "member", ownerId: "member_100", provider: "Github" },
        { accessToken: members[100]?.accessToken, refreshToken: members[100]?.refreshToken },
      );

      expect(result.workspaceGithub).toEqual({ scanned: 2, plaintext: 1, sealed: 1, raced: 0 });
      expect(result.workspaceGranola).toEqual({ scanned: 2, plaintext: 2, sealed: 2, raced: 0 });
      expect(result.memberGithub).toEqual({ scanned: 101, plaintext: 101, sealed: 101, raced: 0 });
      expect(isSealedSecret(github?.accessToken ?? "")).toBe(true);
      expect(sealedAfter).toEqual(sealedBefore);
      expect(granolaWithoutHook?.webhookSecret).toBeNull();
      expect(openedGranola).toEqual({ accessToken: "grn_key", webhookSecret: "whsec_1" });
      expect(openedMember).toEqual({ accessToken: "ghu_100", refreshToken: "ghr_100" });
      expect(members.every((row) => isSealedSecret(row.accessToken))).toBe(true);
    }).pipe(Effect.provide(AppSecretsEncryptionTestLayer)),
  );

  it.effect("does nothing on a second run", () =>
    Effect.gen(function* () {
      const tables = yield* makeTables;
      const layer = Layer.merge(prismaLayer(tables), AppSecretsEncryptionTestLayer);

      yield* backfillIntegrationSecrets({ apply: true }).pipe(Effect.provide(layer));
      const sealed = yield* Ref.get(tables.workspaceLinear);
      const again = yield* backfillIntegrationSecrets({ apply: true }).pipe(Effect.provide(layer));

      expect(again.workspaceLinear).toEqual({ scanned: 1, plaintext: 0, sealed: 0, raced: 0 });
      expect(again.memberGithub.sealed).toBe(0);
      expect(yield* Ref.get(tables.workspaceLinear)).toEqual(sealed);
    }),
  );

  it.effect("skips a row whose secrets changed after it was read", () =>
    Effect.gen(function* () {
      const tables = yield* makeTables;
      const before = yield* Ref.get(tables.workspaceLinear);

      const result = yield* backfillIntegrationSecrets({ apply: true }).pipe(
        Effect.provide(Layer.merge(prismaLayer(tables, ["wl_1"]), AppSecretsEncryptionTestLayer)),
      );

      expect(result.workspaceLinear).toEqual({ scanned: 1, plaintext: 1, sealed: 0, raced: 1 });
      expect(yield* Ref.get(tables.workspaceLinear)).toEqual(before);
    }),
  );
});
