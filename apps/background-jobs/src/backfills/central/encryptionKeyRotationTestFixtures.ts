import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { AgentEnvironmentEncryption, AppSecretsEncryption } from "@reintersect/effect/services";
import { ConfigProvider, Effect, Layer, Schema } from "effect";

const OLD_KEY = Buffer.alloc(32, 21).toString("base64");

const NEW_KEY = Buffer.alloc(32, 22).toString("base64");

const STRAY_KEY = Buffer.alloc(32, 23).toString("base64");

const KEY_NAMES = ["AGENT_ENV_VARIABLE_ENCRYPTION_KEY", "APP_SECRETS_ENCRYPTION_KEY"] as const;

const keyRing = (current: string, previous: ReadonlyArray<string>) =>
  ConfigProvider.fromMap(
    new Map<string, string>(
      KEY_NAMES.flatMap((name) => [
        [name, current] as const,
        [`${name}_PREVIOUS`, previous.join(",")] as const,
      ]),
    ),
  );

export const ONLY_OLD = keyRing(OLD_KEY, []);

export const ONLY_NEW = keyRing(NEW_KEY, []);

export const ONLY_STRAY = keyRing(STRAY_KEY, []);

export const ROTATED = keyRing(NEW_KEY, [OLD_KEY]);

const EncryptionLayer = Layer.mergeAll(
  AgentEnvironmentEncryption.Default,
  AppSecretsEncryption.Default,
);

export const withKeys =
  (provider: ConfigProvider.ConfigProvider) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    effect.pipe(Effect.provide(EncryptionLayer), Effect.withConfigProvider(provider));

const SEALED_MODELS = [
  "agentEnvironmentVariableSecret",
  "memberAgentConversationCodingCommandEnvironment",
  "chatImportPrivate",
  "connectChatInstallationSecret",
  "connectChatPeerSecret",
  "appSecret",
  "appEnvVar",
  "appInstallConfig",
  "appDelivery",
  "mcpConnectorSecret",
  "mcpConnectionSecret",
  "mcpClientRegistration",
  "workspaceGithubIntegrationAuth",
  "workspaceLinearIntegrationAuth",
  "workspaceGranolaIntegrationAuth",
  "githubIntegrationAuth",
  "linearIntegrationAuth",
] as const;

type SealedModel = (typeof SEALED_MODELS)[number];

interface RecordedWrite {
  readonly model: SealedModel;
  readonly where: Readonly<Record<string, unknown>>;
  readonly data: Readonly<Record<string, unknown>>;
}

interface RecordedRead {
  readonly model: SealedModel;
  readonly where: unknown;
}

export interface FakeSealedPrismaOptions {
  readonly rows: Partial<Record<SealedModel, ReadonlyArray<unknown>>>;
  readonly writeCount?: number;
}

export const fakeSealedPrisma = ({ rows, writeCount = 1 }: FakeSealedPrismaOptions) => {
  const writes: Array<RecordedWrite> = [];
  const reads: Array<RecordedRead> = [];
  const delegate = (model: SealedModel) => ({
    count: () => Effect.succeed(rows[model]?.length ?? 0),
    findMany: ({ where }: { readonly where: unknown }) =>
      Effect.sync(() => {
        reads.push({ model, where });

        return rows[model] ?? [];
      }),
    updateMany: ({ where, data }: Omit<RecordedWrite, "model">) =>
      Effect.sync(() => {
        writes.push({ model, where, data });

        return { count: writeCount };
      }),
  });
  const db = Object.fromEntries(SEALED_MODELS.map((model) => [model, delegate(model)]));

  return { writes, reads, layer: Layer.succeed(PrismaService, db as unknown as PrismaService) };
};

export const writtenString = (write: RecordedWrite | undefined, column: string) =>
  Schema.decodeUnknownSync(Schema.String)(write?.data[column]);

export const processRequest = (
  overrides: Partial<ProcessBackfillOptions> & Pick<ProcessBackfillOptions, "target">,
): ProcessBackfillOptions => ({
  scope: { kind: "all" },
  cutoff: new Date("2026-10-21T00:00:00.000Z"),
  parameters: {},
  checkpoint: null,
  itemId: "item-1",
  runId: "run-1",
  ...overrides,
});

export const tableTarget = (id: string) => ({
  kind: "table",
  id,
  workspaceIds: [],
  attributes: {},
});
