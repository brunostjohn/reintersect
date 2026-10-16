import type { ReintersectAppJsonObject, ReintersectAppJsonSchema } from "@reintersect/api/apps";
import type { AppJsonSchemaIssue } from "@reintersect/effect/services";
import type { AppInstallConfigIssueSchema } from "./errors";
import { ReintersectAppJsonObjectSchema } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { openInstallConfigSecrets, validateAgainstJsonSchema } from "@reintersect/effect/services";
import {
  Array,
  Effect,
  Match,
  Option,
  Order,
  Predicate,
  pipe,
  Record,
  Schema,
  String,
} from "effect";
import { dbFailure } from "#apps/registry/access";
import { AppInstallConfigInvalidError } from "./errors";

interface ValidateInstallConfigOptions {
  readonly schema: ReintersectAppJsonSchema | undefined;
  readonly config: ReintersectAppJsonObject;
}

interface MergeStoredInstallConfigOptions extends ValidateInstallConfigOptions {
  readonly installId: Option.Option<string>;
}

type ConfigIssue = typeof AppInstallConfigIssueSchema.Type;

const APP_INSTALL_CONFIG_MAX_BYTES = 16 * 1024;

const JSON_SCHEMA_REFERENCE_DEPTH = 32;

const EMPTY_CONFIG: ReintersectAppJsonObject = {};

const PROBLEM_ORDER: ReadonlyArray<ConfigIssue["problem"]> = [
  "too-large",
  "missing",
  "unknown",
  "type",
];

const utf8 = new TextEncoder();

const ConfigPropertiesSchema = Schema.Struct({
  properties: Schema.Record({ key: Schema.String, value: Schema.Unknown }),
});

const SecretPropertySchema = Schema.Union(
  Schema.Struct({ writeOnly: Schema.Literal(true) }),
  Schema.Struct({ format: Schema.Literal("password") }),
);

const isSecretProperty = Schema.is(SecretPropertySchema);

const SchemaLinksSchema = Schema.Struct({
  $ref: Schema.optional(Schema.String),
  allOf: Schema.optional(Schema.Array(Schema.Unknown)),
  anyOf: Schema.optional(Schema.Array(Schema.Unknown)),
  oneOf: Schema.optional(Schema.Array(Schema.Unknown)),
});

const configIssueOf = ({ path, problem }: AppJsonSchemaIssue): ConfigIssue => ({
  key: `${path[0] ?? ""}`,
  problem: Match.value(problem).pipe(
    Match.when("missing", () => "missing" as const),
    Match.when("unknown", () => "unknown" as const),
    Match.orElse(() => "type" as const),
  ),
});

const byProblem = Order.mapInput(Order.number, ({ problem }: ConfigIssue) =>
  PROBLEM_ORDER.indexOf(problem),
);

const schemaIssues = (schema: ReintersectAppJsonSchema, config: ReintersectAppJsonObject) =>
  pipe(
    validateAgainstJsonSchema({ schema, value: config }),
    Array.map(configIssueOf),
    Array.dedupeWith((left, right) => left.key === right.key),
    Array.sort(byProblem),
  );

const configIssues = ({
  schema,
  config,
}: ValidateInstallConfigOptions): ReadonlyArray<ConfigIssue> => {
  if (utf8.encode(JSON.stringify(config)).length > APP_INSTALL_CONFIG_MAX_BYTES) {
    return [{ key: "", problem: "too-large" }];
  }

  if (schema === undefined) {
    return Array.map(Record.keys(config), (key) => ({ key, problem: "unknown" as const }));
  }

  return schemaIssues(schema, config);
};

const declaredInstallConfig = ({ schema, config }: ValidateInstallConfigOptions) => {
  if (schema === undefined) return EMPTY_CONFIG;

  const undeclared = Array.filterMap(
    validateAgainstJsonSchema({ schema, value: config }),
    ({ path, problem }) =>
      problem === "unknown" && path.length === 1 ? Option.some(`${path[0]}`) : Option.none(),
  );

  return Record.filter(config, (_, key) => !Array.contains(undeclared, key));
};

export const validateInstallConfig = (options: ValidateInstallConfigOptions) => {
  const issues = configIssues(options);

  return Array.isNonEmptyReadonlyArray(issues)
    ? Effect.fail(new AppInstallConfigInvalidError({ issues }))
    : Effect.succeed(options.config);
};

const pointerChild = (parent: unknown, segment: string) =>
  Option.flatMap(Option.liftThrowable(decodeURIComponent)(segment), (decoded) =>
    Option.flatMap(Option.liftPredicate(parent, Predicate.isRecord), (record) =>
      Record.get(record, decoded.replaceAll("~1", "/").replaceAll("~0", "~")),
    ),
  );

const referenceTarget = (root: unknown, reference: string) =>
  reference === "#"
    ? Option.some(root)
    : Option.flatMap(Option.liftPredicate(reference, String.startsWith("#/")), (pointer) =>
        Array.reduce(String.split(pointer.slice(2), "/"), Option.some(root), (node, segment) =>
          Option.flatMap(node, (parent) => pointerChild(parent, segment)),
        ),
      );

const schemaVariants = (root: unknown, node: unknown, depth: number): ReadonlyArray<unknown> =>
  Option.match(
    Option.filter(
      Schema.decodeUnknownOption(SchemaLinksSchema)(node),
      () => depth <= JSON_SCHEMA_REFERENCE_DEPTH,
    ),
    {
      onNone: () => [],
      onSome: ({ $ref, allOf = [], anyOf = [], oneOf = [] }) => [
        node,
        ...pipe(
          Option.fromNullable($ref),
          Option.flatMap((reference) => referenceTarget(root, reference)),
          Option.match({
            onNone: () => [],
            onSome: (target) => schemaVariants(root, target, depth + 1),
          }),
        ),
        ...Array.flatMap([...allOf, ...anyOf, ...oneOf], (member) =>
          schemaVariants(root, member, depth + 1),
        ),
      ],
    },
  );

export const secretInstallConfigKeys = (schema: ReintersectAppJsonSchema | undefined) =>
  Option.match(Option.fromNullable(schema), {
    onNone: () => Array.empty<string>(),
    onSome: (root) =>
      pipe(
        schemaVariants(root, root, 0),
        Array.filterMap((variant) => Schema.decodeUnknownOption(ConfigPropertiesSchema)(variant)),
        Array.flatMap(({ properties }) => Record.toEntries(properties)),
        Array.filterMap(([key, property]) =>
          Array.some(schemaVariants(root, property, 0), (variant) => isSecretProperty(variant))
            ? Option.some(key)
            : Option.none(),
        ),
        Array.dedupe,
      ),
  });

const loadInstallSettings = Effect.fn("apps.install.loadSettings")(function* (installId: string) {
  const db = yield* PrismaService;

  const stored = yield* db.appInstallConfig
    .findUnique({ where: { installId }, select: { settings: true } })
    .pipe(Effect.mapError(dbFailure("Failed to load the install settings")));

  return Schema.decodeUnknownOption(ReintersectAppJsonObjectSchema)(stored?.settings).pipe(
    Option.getOrElse(() => EMPTY_CONFIG),
  );
});

export const configuredInstallKeys = (installId: Option.Option<string>) =>
  Option.match(installId, {
    onNone: () => Effect.succeed(Array.empty<string>()),
    onSome: (id) => Effect.map(loadInstallSettings(id), Record.keys),
  });

export const mergeStoredInstallConfig = Effect.fn("apps.install.mergeStoredConfig")(function* ({
  installId,
  schema,
  config,
}: MergeStoredInstallConfigOptions) {
  const stored = yield* Option.match(installId, {
    onNone: () => Effect.succeed(EMPTY_CONFIG),
    onSome: (id) =>
      loadInstallSettings(id).pipe(
        Effect.flatMap((settings) => openInstallConfigSecrets({ installId: id, config: settings })),
        Effect.catchTag("AppInstallConfigUnreadableError", () =>
          Effect.logWarning("Saved install settings are unreadable; replacing them", {
            installId: id,
          }).pipe(Effect.as(EMPTY_CONFIG)),
        ),
      ),
  });

  return yield* validateInstallConfig({
    schema,
    config: { ...declaredInstallConfig({ schema, config: stored }), ...config },
  });
});
