import type { FakeSealedPrismaOptions } from "./encryptionKeyRotationTestFixtures";
import type { BackfillScope, DiscoverBackfillOptions } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { sealAppEnvVar } from "@reintersect/effect/services";
import { type ConfigProvider, Effect, Redacted } from "effect";
import { EncryptionKeyRotationBackfill } from "./encryptionKeyRotation";
import { AgentEnvironmentVariableSecrets } from "./encryptionKeyRotationAgentTables";
import { AppEnvVars } from "./encryptionKeyRotationAppTables";
import {
  fakeSealedPrisma,
  ONLY_NEW,
  ONLY_OLD,
  ONLY_STRAY,
  processRequest,
  ROTATED,
  tableTarget,
  withKeys,
} from "./encryptionKeyRotationTestFixtures";
import { findBackfill } from "./registry";

const WORKSPACES: BackfillScope = { kind: "workspaces", workspaceIds: ["org-1"] };

const ENV_VAR = { appId: "app-1", environment: "Production" as const, key: "API_KEY" };

const envVarRow = (id: string, valueEnvelope: string) => ({ id, ...ENV_VAR, valueEnvelope });

const sealEnvVar = (sealWith: ConfigProvider.ConfigProvider) =>
  withKeys(sealWith)(sealAppEnvVar({ ...ENV_VAR, value: Redacted.make("env-var-secret") }));

const rotated = <A, E, R>(effect: Effect.Effect<A, E, R>, prisma: FakeSealedPrismaOptions) => {
  const fake = fakeSealedPrisma(prisma);

  return effect.pipe(
    Effect.provide(fake.layer),
    withKeys(ROTATED),
    Effect.map((result) => ({ result, writes: fake.writes, reads: fake.reads })),
  );
};

const discoverRequest = (scope: BackfillScope): DiscoverBackfillOptions => ({
  scope,
  cutoff: new Date("2026-10-21T00:00:00.000Z"),
  parameters: {},
  cursor: null,
});

describe("encryption key rotation backfill", () => {
  it.effect("is registered in Backfill Central", () =>
    Effect.gen(function* () {
      const definition = yield* findBackfill("encryption-key-rotation");

      expect(definition.metadata.id).toBe("encryption-key-rotation");
      expect(definition.maxConcurrency).toBe(4);
    }),
  );

  it.effect("discovers one record per sealed table with its key and row count", () =>
    Effect.gen(function* () {
      const { result } = yield* rotated(
        EncryptionKeyRotationBackfill.discover(discoverRequest({ kind: "all" })),
        { rows: { appEnvVar: [{}, {}], mcpClientRegistration: [{}] } },
      );
      const envVars = result.items.find(({ id }) => id === "AppEnvVar");
      const registrations = result.items.find(({ id }) => id === "McpClientRegistration");

      expect(result.nextCursor).toBeNull();
      expect(result.items).toHaveLength(17);
      expect(new Set(result.items.map(({ kind, id }) => `${kind}:${id}`)).size).toBe(17);
      expect(envVars).toEqual({
        kind: "table",
        id: "AppEnvVar",
        workspaceIds: [],
        attributes: { key: "APP_SECRETS_ENCRYPTION_KEY", rows: 2 },
      });
      expect(registrations?.attributes).toEqual({ key: "APP_SECRETS_ENCRYPTION_KEY", rows: 1 });
      expect(
        result.items.find(({ id }) => id === "AgentEnvironmentVariableSecret")?.attributes.key,
      ).toBe("AGENT_ENV_VARIABLE_ENCRYPTION_KEY");
    }),
  );

  it.effect("skips the product-wide registration table for a workspace run", () =>
    Effect.gen(function* () {
      const { result } = yield* rotated(
        EncryptionKeyRotationBackfill.discover(discoverRequest(WORKSPACES)),
        { rows: {} },
      );
      const registrations = result.items.find(({ id }) => id === "McpClientRegistration");
      const envVars = result.items.find(({ id }) => id === "AppEnvVar");

      expect(registrations?.workspaceIds).toEqual([]);
      expect(registrations?.attributes.skipReason).toBe("global_table");
      expect(envVars?.workspaceIds).toEqual(["org-1"]);
      expect(envVars?.attributes.skipReason).toBeUndefined();
    }),
  );

  it.effect("pages a table by id inside the run's workspaces", () =>
    Effect.gen(function* () {
      const scoped = yield* rotated(
        AppEnvVars.step({ workspaces: { in: ["org-1"] }, after: "env-var-0" }),
        { rows: {} },
      );
      const everywhere = yield* rotated(AppEnvVars.step({ workspaces: undefined, after: null }), {
        rows: {},
      });
      const variables = yield* rotated(
        AgentEnvironmentVariableSecrets.step({ workspaces: { in: ["org-1"] }, after: null }),
        { rows: {} },
      );

      expect(scoped.reads).toEqual([
        {
          model: "appEnvVar",
          where: { app: { organizationId: { in: ["org-1"] } }, id: { gt: "env-var-0" } },
        },
      ]);
      expect(everywhere.reads[0]?.where).toEqual({ id: undefined });
      expect(variables.reads[0]?.where).toEqual({
        variable: {
          OR: [
            { organizationId: { in: ["org-1"] } },
            { member: { organizationId: { in: ["org-1"] } } },
          ],
        },
        variableId: undefined,
      });
      expect(scoped.result).toEqual({
        tally: { resealed: 0, raced: 0, current: 0, unreadable: 0 },
        after: null,
        full: false,
      });
    }),
  );

  it.effect("writes nothing for current or unreadable rows and counts a lost race", () =>
    Effect.gen(function* () {
      const current = yield* sealEnvVar(ONLY_NEW);
      const stray = yield* sealEnvVar(ONLY_STRAY);
      const stale = yield* sealEnvVar(ONLY_OLD);

      const untouched = yield* rotated(AppEnvVars.step({ workspaces: undefined, after: null }), {
        rows: { appEnvVar: [envVarRow("env-var-1", current), envVarRow("env-var-2", stray)] },
      });
      const raced = yield* rotated(AppEnvVars.step({ workspaces: undefined, after: null }), {
        rows: { appEnvVar: [envVarRow("env-var-3", stale)] },
        writeCount: 0,
      });

      expect(untouched.writes).toEqual([]);
      expect(untouched.result.tally).toEqual({ resealed: 0, raced: 0, current: 1, unreadable: 1 });
      expect(untouched.result.after).toBe("env-var-2");
      expect(raced.writes).toHaveLength(1);
      expect(raced.result.tally).toEqual({ resealed: 0, raced: 1, current: 0, unreadable: 0 });
    }),
  );

  it.effect("returns pending with the next cursor after a full page", () =>
    Effect.gen(function* () {
      const current = yield* sealEnvVar(ONLY_NEW);
      const rows = Array.from({ length: 100 }, (_, index) =>
        envVarRow(`env-var-${String(index).padStart(3, "0")}`, current),
      );

      const { result, writes } = yield* rotated(
        EncryptionKeyRotationBackfill.process(processRequest({ target: tableTarget("AppEnvVar") })),
        { rows: { appEnvVar: rows } },
      );

      expect(writes).toEqual([]);
      expect(result).toEqual({
        status: "pending",
        checkpoint: {
          runId: "run-1",
          after: "env-var-099",
          resealed: 0,
          raced: 0,
          current: 100,
          unreadable: 0,
        },
      });
    }),
  );

  it.effect("continues from the checkpoint and succeeds with the run's totals", () =>
    Effect.gen(function* () {
      const stale = yield* sealEnvVar(ONLY_OLD);

      const { result, reads, writes } = yield* rotated(
        EncryptionKeyRotationBackfill.process(
          processRequest({
            target: tableTarget("AppEnvVar"),
            checkpoint: {
              runId: "run-1",
              after: "env-var-0",
              resealed: 2,
              raced: 1,
              current: 3,
              unreadable: 0,
            },
          }),
        ),
        { rows: { appEnvVar: [envVarRow("env-var-1", stale)] } },
      );

      expect(reads[0]?.where).toEqual({ id: { gt: "env-var-0" } });
      expect(writes).toHaveLength(1);
      expect(result).toEqual({
        status: "succeeded",
        metrics: { resealed: 3, raced: 1, current: 3, unreadable: 0 },
      });
    }),
  );

  it.effect("rescans from the first row when the checkpoint belongs to an earlier run", () =>
    Effect.gen(function* () {
      const stale = yield* sealEnvVar(ONLY_OLD);

      const { result, reads } = yield* rotated(
        EncryptionKeyRotationBackfill.process(
          processRequest({
            target: tableTarget("AppEnvVar"),
            runId: "run-2",
            checkpoint: {
              runId: "run-1",
              after: "env-var-5",
              resealed: 7,
              raced: 2,
              current: 9,
              unreadable: 3,
            },
          }),
        ),
        { rows: { appEnvVar: [envVarRow("env-var-1", stale)] } },
      );

      expect(reads[0]?.where).toEqual({ id: undefined });
      expect(result).toEqual({
        status: "succeeded",
        metrics: { resealed: 1, raced: 0, current: 0, unreadable: 0 },
      });
    }),
  );

  it.effect("succeeds rather than reporting already_complete when a write lost a race", () =>
    Effect.gen(function* () {
      const stale = yield* sealEnvVar(ONLY_OLD);

      const { result } = yield* rotated(
        EncryptionKeyRotationBackfill.process(processRequest({ target: tableTarget("AppEnvVar") })),
        { rows: { appEnvVar: [envVarRow("env-var-1", stale)] }, writeCount: 0 },
      );

      expect(result).toEqual({
        status: "succeeded",
        metrics: { resealed: 0, raced: 1, current: 0, unreadable: 0 },
      });
    }),
  );

  it.effect("reports already_complete when no row needed a previous key", () =>
    Effect.gen(function* () {
      const current = yield* sealEnvVar(ONLY_NEW);

      const { result } = yield* rotated(
        EncryptionKeyRotationBackfill.process(processRequest({ target: tableTarget("AppEnvVar") })),
        { rows: { appEnvVar: [envVarRow("env-var-1", current)] } },
      );

      expect(result).toEqual({ status: "skipped", reason: "already_complete" });
    }),
  );

  it.effect("fails the record when a row opens with no configured key", () =>
    Effect.gen(function* () {
      const stray = yield* sealEnvVar(ONLY_STRAY);
      const stale = yield* sealEnvVar(ONLY_OLD);

      const fake = fakeSealedPrisma({
        rows: { appEnvVar: [envVarRow("env-var-1", stray), envVarRow("env-var-2", stale)] },
      });
      const error = yield* EncryptionKeyRotationBackfill.process(
        processRequest({ target: tableTarget("AppEnvVar") }),
      ).pipe(Effect.provide(fake.layer), withKeys(ROTATED), Effect.flip);

      expect(error).toMatchObject({ _tag: "BackfillItemFailed", code: "unreadable_envelope" });
      expect(fake.writes).toHaveLength(1);
      expect(fake.writes[0]?.where).toEqual({ id: "env-var-2", valueEnvelope: stale });
    }),
  );

  it.effect("skips the product-wide table for a workspace run without reading it", () =>
    Effect.gen(function* () {
      const { result, reads } = yield* rotated(
        EncryptionKeyRotationBackfill.process(
          processRequest({ target: tableTarget("McpClientRegistration"), scope: WORKSPACES }),
        ),
        { rows: { mcpClientRegistration: [{}] } },
      );

      expect(result).toEqual({ status: "skipped", reason: "global_table" });
      expect(reads).toEqual([]);
    }),
  );

  it.effect("fails a record for a table it does not know", () =>
    Effect.gen(function* () {
      const fake = fakeSealedPrisma({ rows: {} });
      const error = yield* EncryptionKeyRotationBackfill.process(
        processRequest({ target: tableTarget("Unknown") }),
      ).pipe(Effect.provide(fake.layer), withKeys(ROTATED), Effect.flip);

      expect(error).toMatchObject({ _tag: "BackfillItemFailed", code: "unknown_table" });
    }),
  );
});
