import type { IntegrationBlockDefinition } from "./types";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, Record, Schema } from "effect";
import { IntegrationBlockInstallNotFoundError, IntegrationBlockTypeUnknownError } from "./errors";

const INPUT_HANDLE_PREFIX = "i:";

const ManifestInputSchema = Schema.Struct({
  kind: Schema.Literal("choice"),
  values: Schema.Array(Schema.String),
  multiple: Schema.optional(Schema.Boolean),
  anonymous: Schema.optional(Schema.Boolean),
});

const JsonSchemaObject = Schema.Record({ key: Schema.String, value: Schema.Unknown });

const ManifestActionSchema = Schema.Struct({
  name: Schema.String,
  args: Schema.optional(JsonSchemaObject),
  input: Schema.optional(JsonSchemaObject),
  hints: Schema.Struct({ readOnly: Schema.Boolean, destructive: Schema.Boolean }),
  agent: Schema.Boolean,
});

const ManifestBlockSchema = Schema.Struct({
  type: Schema.String,
  title: Schema.String,
  insertable: Schema.Boolean,
  reopenable: Schema.Boolean,
  props: Schema.optional(JsonSchemaObject),
  state: Schema.optional(JsonSchemaObject),
  inputs: Schema.Record({ key: Schema.String, value: ManifestInputSchema }),
  actions: Schema.Array(ManifestActionSchema),
  staleAfter: Schema.optional(Schema.Number.pipe(Schema.int(), Schema.positive())),
});

const ManifestBlocksSchema = Schema.Struct({ blocks: Schema.Array(ManifestBlockSchema) });

const INSTALL_SELECT = {
  id: true,
  appId: true,
  organizationId: true,
  kind: true,
  memberId: true,
  status: true,
  scopes: true,
  installedByMemberId: true,
  app: { select: { archivedAt: true, ownerMemberId: true } },
  version: { select: { manifest: true } },
} as const;

export const blockDefinitionOf = (
  manifest: unknown,
  blockType: string,
): Option.Option<IntegrationBlockDefinition> =>
  Option.flatMap(Schema.decodeUnknownOption(ManifestBlocksSchema)(manifest), ({ blocks }) =>
    Array.findFirst(blocks, (block) => block.type === blockType),
  );

export const manifestInputOf = (definition: IntegrationBlockDefinition, input: string) =>
  Option.orElse(Record.get(definition.inputs, input), () =>
    Option.flatMap(
      Option.liftPredicate(input, (name) => name.startsWith(INPUT_HANDLE_PREFIX)),
      (name) => Record.get(definition.inputs, name.slice(INPUT_HANDLE_PREFIX.length)),
    ),
  );

export const loadBlockInstall = Effect.fn("integrationBlocks.loadInstall")(function* (
  installId: string,
) {
  const db = yield* PrismaService;

  return yield* db.appInstall.findUnique({ where: { id: installId }, select: INSTALL_SELECT }).pipe(
    Effect.flatMap(Effect.fromNullable),
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(new IntegrationBlockInstallNotFoundError({ installId })),
    ),
  );
});

interface RequireBlockDefinitionOptions {
  readonly appId: string;
  readonly manifest: unknown;
  readonly blockType: string;
}

export const requireBlockDefinition = ({
  appId,
  manifest,
  blockType,
}: RequireBlockDefinitionOptions) =>
  Option.match(blockDefinitionOf(manifest, blockType), {
    onNone: () => Effect.fail(new IntegrationBlockTypeUnknownError({ appId, blockType })),
    onSome: Effect.succeed,
  });
