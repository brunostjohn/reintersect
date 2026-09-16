import { Buffer } from "node:buffer";
import { Effect, ParseResult, Schema } from "effect";
import { parse, stringify } from "smol-toml";
import {
  MAX_WORKSPACE_DOCKER_IMAGES,
  normalizeWorkspaceScripts,
  WORKSPACE_TOOL_NAMES,
  WorkspaceDockerImageSchema,
  WorkspaceScriptsSchema,
  WorkspaceToolNameSchema,
  workspaceScriptDependencyIssue,
  workspaceScriptResources,
} from "./codingWorkspaceScriptConfiguration";

export const WORKSPACE_CONFIGURATION_FILENAME = "reintersect.toml";
export const MAX_WORKSPACE_CONFIGURATION_BYTES = 64 * 1024;
export const MAX_WORKSPACE_CONFIGURATION_COMMANDS = 32;
export const MAX_WORKSPACE_CONFIGURATION_CACHES = 20;
export const DEFAULT_WORKSPACE_SETUP_TIMEOUT_SECONDS = 15 * 60;
export const MAX_WORKSPACE_SETUP_TIMEOUT_SECONDS = 30 * 60;

const RepositoryPathSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(1024),
  Schema.annotations({
    description:
      "Repository-relative cache path. Absolute paths, parent traversal, .git, and global package-manager stores are unsupported.",
  }),
);
const ToolVersionSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(128),
  Schema.annotations({
    description: "Optional explicit version that must agree with the repository's native pin.",
  }),
);
const ToolVersionsSchema = Schema.Struct({
  node: Schema.optional(ToolVersionSchema),
  npm: Schema.optional(ToolVersionSchema),
  pnpm: Schema.optional(ToolVersionSchema),
  yarn: Schema.optional(ToolVersionSchema),
  bun: Schema.optional(ToolVersionSchema),
  python: Schema.optional(ToolVersionSchema),
  uv: Schema.optional(ToolVersionSchema),
}).pipe(
  Schema.annotations({
    description:
      "Optional explicit tool versions. Prefer packageManager, .nvmrc, .node-version, and .python-version pins.",
  }),
);

const ToolchainSchema = Schema.Struct({
  tools: Schema.optional(
    Schema.Array(WorkspaceToolNameSchema).pipe(
      Schema.maxItems(WORKSPACE_TOOL_NAMES.length),
      Schema.annotations({ description: "Tools to provision before workspace initialization." }),
    ),
  ),
  versions: Schema.optional(ToolVersionsSchema),
  system_packages: Schema.optional(
    Schema.Array(
      Schema.String.pipe(
        Schema.minLength(1),
        Schema.maxLength(128),
        Schema.annotations({ description: "APT package name, such as libvips or graphicsmagick." }),
      ),
    ).pipe(
      Schema.maxItems(32),
      Schema.annotations({ description: "System packages installed with APT before setup." }),
    ),
  ),
  setup: Schema.optional(
    WorkspaceScriptsSchema.pipe(
      Schema.annotations({
        description:
          "Toolchain commands: ordered strings, parallel groups, or objects with optional IDs and explicit dependencies.",
      }),
    ),
  ),
}).pipe(
  Schema.annotations({
    description: "Toolchain requirements executed before cache restoration and workspace init.",
  }),
);

const DockerSchema = Schema.Struct({
  images: Schema.optional(
    Schema.Array(WorkspaceDockerImageSchema).pipe(
      Schema.maxItems(MAX_WORKSPACE_DOCKER_IMAGES),
      Schema.annotations({ description: "Docker images to pre-pull during workspace setup." }),
    ),
  ),
}).pipe(Schema.annotations({ description: "Optional Docker image preparation." }));

const WorkspaceSchema = Schema.Struct({
  init: Schema.optional(
    WorkspaceScriptsSchema.pipe(
      Schema.annotations({
        description:
          "Initialization commands: ordered strings, parallel groups, or objects with optional IDs and explicit dependencies.",
      }),
    ),
  ),
  timeout_seconds: Schema.optional(
    Schema.Int.pipe(
      Schema.between(1, MAX_WORKSPACE_SETUP_TIMEOUT_SECONDS),
      Schema.annotations({
        description: "Total setup timeout in seconds. Defaults to 900 and cannot exceed 1800.",
      }),
    ),
  ),
}).pipe(Schema.annotations({ description: "Workspace initialization behavior." }));

const CacheSchema = Schema.Struct({
  name: Schema.String.pipe(
    Schema.pattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
    Schema.annotations({ description: "Unique cache name." }),
  ),
  paths: Schema.Array(RepositoryPathSchema).pipe(
    Schema.minItems(1),
    Schema.maxItems(32),
    Schema.annotations({
      description:
        "Repository-relative cache directories. Use node_modules/.pnpm for pnpm rather than a global store.",
    }),
  ),
  key_files: Schema.optional(
    Schema.Array(RepositoryPathSchema).pipe(
      Schema.maxItems(32),
      Schema.annotations({
        description:
          "Repository-relative files whose contents fingerprint cache generations, such as pnpm-lock.yaml.",
      }),
    ),
  ),
}).pipe(
  Schema.annotations({
    description:
      "Repository-local cache entry. Cache node_modules/.pnpm rather than a global pnpm store.",
  }),
);

export const WorkspaceConfigurationSchema = Schema.Struct({
  version: Schema.Literal(1).pipe(
    Schema.annotations({ description: "Workspace configuration contract version. Always 1." }),
  ),
  toolchain: Schema.optional(ToolchainSchema),
  docker: Schema.optional(DockerSchema),
  workspace: Schema.optional(WorkspaceSchema),
  cache: Schema.optional(
    Schema.Array(CacheSchema).pipe(
      Schema.maxItems(MAX_WORKSPACE_CONFIGURATION_CACHES),
      Schema.annotations({
        description:
          "Repository-local caches restored before workspace initialization and saved after setup succeeds.",
      }),
    ),
  ),
}).pipe(
  Schema.annotations({
    description:
      "Canonical reintersect.toml configuration. Repository-native version pins remain authoritative.",
  }),
);

export type WorkspaceConfiguration = Schema.Schema.Type<typeof WorkspaceConfigurationSchema>;
export type WorkspaceCacheConfiguration = Schema.Schema.Type<typeof CacheSchema>;

export class CodingWorkspaceConfigurationParseError extends Schema.TaggedError<CodingWorkspaceConfigurationParseError>()(
  "CodingWorkspaceConfigurationParseError",
  { message: Schema.String },
) {}

export class CodingWorkspaceConfigurationInvalidError extends Schema.TaggedError<CodingWorkspaceConfigurationInvalidError>()(
  "CodingWorkspaceConfigurationInvalidError",
  { message: Schema.String },
) {}

export class CodingWorkspaceConfigurationTooLargeError extends Schema.TaggedError<CodingWorkspaceConfigurationTooLargeError>()(
  "CodingWorkspaceConfigurationTooLargeError",
  { message: Schema.String },
) {}

const invalid = (message: string) => new CodingWorkspaceConfigurationInvalidError({ message });
const tooLarge = () =>
  new CodingWorkspaceConfigurationTooLargeError({
    message: `reintersect.toml must be ${MAX_WORKSPACE_CONFIGURATION_BYTES / 1024} KB or smaller.`,
  });

const issuePath = (path: ReadonlyArray<PropertyKey>) =>
  path.reduce<string>(
    (formatted, part) =>
      typeof part === "number"
        ? `${formatted}[${part}]`
        : `${formatted}${formatted ? "." : ""}${String(part)}`,
    "",
  );

const safeIssueMessage = (issue: ParseResult.ArrayFormatterIssue) => {
  const path = issuePath(issue.path);
  const location = path.length === 0 ? "configuration" : path;

  if (issue._tag === "Unexpected") return `${location}: unsupported field.`;
  if (issue._tag === "Missing") return `${location}: required field is missing.`;

  const [expectation = "invalid value"] = issue.message.split(", actual ");

  return `${location}: ${expectation}.`;
};

const invalidSchema = (error: ParseResult.ParseError) => {
  const issues = ParseResult.ArrayFormatter.formatErrorSync(error)
    .slice(0, 5)
    .map(safeIssueMessage);

  return invalid(`reintersect.toml doesn't match what Reintersect accepts: ${issues.join(" ")}`);
};

const safePath = (path: string) => {
  const segments = path.split("/");

  return !(
    path.startsWith("/") ||
    path === "~" ||
    path.startsWith("~/") ||
    path.includes("\\") ||
    path.includes("\0") ||
    segments.includes("..") ||
    segments.includes(".git")
  );
};

const normalizePath = (path: string) => path.replace(/^\.\//, "").replace(/\/$/, "");

const validatePaths = (configuration: WorkspaceConfiguration) => {
  const caches = configuration.cache ?? [];
  const cacheNames = caches.map(({ name }) => name);
  if (new Set(cacheNames).size !== cacheNames.length)
    return Effect.fail(invalid("Cache names must be unique."));

  const cachePaths = caches.flatMap(({ key_files = [], paths }, cacheIndex) => [
    ...paths.map((path, pathIndex) => ({
      location: `cache[${cacheIndex}].paths[${pathIndex}]`,
      path,
    })),
    ...key_files.map((path, pathIndex) => ({
      location: `cache[${cacheIndex}].key_files[${pathIndex}]`,
      path,
    })),
  ]);
  const invalidPath = cachePaths.find(({ path }) => !safePath(path) || normalizePath(path) === "");

  return invalidPath === undefined
    ? Effect.succeed(
        configuration.cache === undefined
          ? configuration
          : {
              ...configuration,
              cache: caches.map((cache) => ({
                ...cache,
                paths: cache.paths.map(normalizePath),
                key_files: cache.key_files?.map(normalizePath),
              })),
            },
      )
    : Effect.fail(
        invalid(
          `${invalidPath.location}: cache paths must be non-empty and stay within the repository.`,
        ),
      );
};

const validateCounts = (configuration: WorkspaceConfiguration) => {
  const commands = normalizeWorkspaceScripts([
    ...(configuration.toolchain?.setup ?? []),
    ...(configuration.workspace?.init ?? []),
  ]).flatMap((script) => script.commands);
  const systemPackages = configuration.toolchain?.system_packages ?? [];

  return commands.length + systemPackages.length <= MAX_WORKSPACE_CONFIGURATION_COMMANDS
    ? Effect.succeed(configuration)
    : Effect.fail(
        invalid(`Workspace setup is limited to ${MAX_WORKSPACE_CONFIGURATION_COMMANDS} commands.`),
      );
};

const validateScripts = (configuration: WorkspaceConfiguration) => {
  const phases = [
    { name: "toolchain.setup", entries: configuration.toolchain?.setup ?? [] },
    { name: "workspace.init", entries: configuration.workspace?.init ?? [] },
  ];
  const issue = phases
    .map(({ name, entries }) => ({ name, issue: workspaceScriptDependencyIssue(entries) }))
    .find((phase) => phase.issue !== undefined);

  if (issue !== undefined) return Effect.fail(invalid(`${issue.name}: ${issue.issue}`));
  if (workspaceScriptResources(configuration).images.length > MAX_WORKSPACE_DOCKER_IMAGES) {
    return Effect.fail(
      invalid(
        `Workspace setup is limited to ${MAX_WORKSPACE_DOCKER_IMAGES} distinct Docker images.`,
      ),
    );
  }

  return Effect.succeed(configuration);
};

export const validateWorkspaceConfiguration = Effect.fn("codingWorkspace.validateConfiguration")(
  function* (value: unknown) {
    const configuration = yield* Schema.decodeUnknown(WorkspaceConfigurationSchema, {
      onExcessProperty: "error",
    })(value).pipe(Effect.mapError(invalidSchema));

    return yield* validateCounts(configuration).pipe(
      Effect.flatMap(validateScripts),
      Effect.flatMap(validatePaths),
    );
  },
);

export const serializeWorkspaceConfiguration = Effect.fn("codingWorkspace.serializeConfiguration")(
  function* (configuration: WorkspaceConfiguration) {
    const validated = yield* validateWorkspaceConfiguration(configuration);
    const serialized = stringify(validated);
    const content = serialized.endsWith("\n") ? serialized : `${serialized}\n`;

    if (Buffer.byteLength(content, "utf8") > MAX_WORKSPACE_CONFIGURATION_BYTES) {
      return yield* tooLarge();
    }

    return content;
  },
);

export const decodeWorkspaceConfiguration = Effect.fn("codingWorkspace.decodeConfiguration")(
  function* (content: string) {
    if (Buffer.byteLength(content, "utf8") > MAX_WORKSPACE_CONFIGURATION_BYTES) {
      return yield* tooLarge();
    }

    const parsed = yield* Effect.try({
      try: () => parse(content),
      catch: () =>
        new CodingWorkspaceConfigurationParseError({
          message: "reintersect.toml isn't valid TOML.",
        }),
    });
    return yield* validateWorkspaceConfiguration(parsed);
  },
);
