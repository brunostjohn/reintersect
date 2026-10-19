import { Schema } from "effect";

export const STACK_REGISTRY_VERSION = 2;
export const STACK_SLOT_COUNT = 16;
export const STACK_PORT_BASE = 20_000;
export const STACK_PORT_BLOCK_SIZE = 100;
export const PORTLESS_PROXY_PORT = 1355;

export const PortSet = Schema.Struct({
  backend: Schema.Number,
  worker: Schema.Number,
  dashboard: Schema.Number,
  mcp: Schema.Number,
  landing: Schema.Number,
  mobile: Schema.Number,
  postgres: Schema.Number,
  redis: Schema.Number,
  meilisearch: Schema.Number,
  zero: Schema.Number,
  toxiproxy: Schema.Number,
  jaeger: Schema.Number,
  otlpGrpc: Schema.Number,
  otlpHttp: Schema.Number,
});

export type PortSet = typeof PortSet.Type;

export const StackPorts = Schema.Struct({
  dev: PortSet,
  e2e: PortSet,
});

export type StackPorts = typeof StackPorts.Type;

export const StackUrls = Schema.Struct({
  dashboard: Schema.String,
  api: Schema.String,
  zero: Schema.String,
  search: Schema.String,
});

export type StackUrls = typeof StackUrls.Type;

export const StackSource = Schema.Struct({
  head: Schema.String,
  workspaceHash: Schema.String,
  databaseHash: Schema.String,
});

export type StackSource = typeof StackSource.Type;

export const StackProfile = Schema.Literal(
  "landing",
  "memo",
  "desktop",
  "mobile",
  "observability",
  "previews",
);

export type StackProfile = typeof StackProfile.Type;

export const E2eApp = Schema.Literal("dashboard", "shared");

export type E2eApp = typeof E2eApp.Type;

const StoredRuntimeIdentity = {
  ownershipToken: Schema.String,
  profiles: Schema.Array(Schema.String),
};

const TmuxIdentity = {
  ...StoredRuntimeIdentity,
  paneId: Schema.String,
  sessionId: Schema.String,
  sessionName: Schema.String,
  windowName: Schema.String,
};

export const ForegroundRuntime = Schema.TaggedStruct("Foreground", {
  ...StoredRuntimeIdentity,
  cwd: Schema.String,
  pid: Schema.Number,
  tokenPath: Schema.String,
});

export const PreparingRuntime = Schema.TaggedStruct("Preparing", {
  ...StoredRuntimeIdentity,
  ownerPid: Schema.Number,
});

export const TmuxClaimedRuntime = Schema.TaggedStruct("TmuxClaimed", {
  ...StoredRuntimeIdentity,
  ownerPid: Schema.Number,
  sessionName: Schema.String,
  windowName: Schema.String,
});

export const TmuxStartingRuntime = Schema.TaggedStruct("TmuxStarting", TmuxIdentity);

export const TmuxRunningRuntime = Schema.TaggedStruct("TmuxRunning", {
  ...TmuxIdentity,
  cwd: Schema.String,
  pid: Schema.Number,
  tokenPath: Schema.String,
});

export const TmuxExitedRuntime = Schema.TaggedStruct("TmuxExited", {
  ...TmuxIdentity,
  exitCode: Schema.optional(Schema.Number),
  failureBoundary: Schema.optional(Schema.String),
});

export const ActiveStackRuntime = Schema.Union(
  ForegroundRuntime,
  PreparingRuntime,
  TmuxClaimedRuntime,
  TmuxStartingRuntime,
  TmuxRunningRuntime,
  TmuxExitedRuntime,
);

export type ActiveStackRuntime = typeof ActiveStackRuntime.Type;

export const StoppingRuntime = Schema.TaggedStruct("Stopping", {
  ownershipToken: Schema.String,
  previous: Schema.optional(ActiveStackRuntime),
});

export const StackLifecycle = Schema.Union(ActiveStackRuntime, StoppingRuntime);

export type StackLifecycle = typeof StackLifecycle.Type;

export const E2eLifecycle = Schema.Struct({
  cwd: Schema.String,
  ownershipToken: Schema.String,
  ownerPid: Schema.Number,
  startedAt: Schema.Number,
  tokenPath: Schema.String,
});

export type E2eLifecycle = typeof E2eLifecycle.Type;

export const StackMaintenance = Schema.Struct({
  ownershipToken: Schema.String,
  ownerPid: Schema.Number,
  startedAt: Schema.Number,
});

export type StackMaintenance = typeof StackMaintenance.Type;

export const StackLease = Schema.Struct({
  worktreePath: Schema.String,
  slug: Schema.String,
  slot: Schema.Number,
  projectName: Schema.String,
  e2eProjectName: Schema.String,
  ownerPid: Schema.Number,
  lifecycle: Schema.optional(StackLifecycle),
  e2eLifecycle: Schema.optional(E2eLifecycle),
  preparationIncomplete: Schema.optional(Schema.Boolean),
  dataInitialized: Schema.optional(Schema.Boolean),
  source: Schema.optional(StackSource),
  createdAt: Schema.Number,
  ports: StackPorts,
  urls: StackUrls,
});

export type StackLease = typeof StackLease.Type;

export const StackRegistry = Schema.Struct({
  version: Schema.Literal(STACK_REGISTRY_VERSION),
  leases: Schema.Array(StackLease),
  maintenance: Schema.optional(StackMaintenance),
});

export type StackRegistry = typeof StackRegistry.Type;

export interface StackRuntime {
  readonly cwd: string;
  readonly stateDirectory: string;
  readonly environment: Record<string, string | undefined>;
  readonly pid: number;
}

export interface LeaseResult {
  readonly lease: StackLease;
  readonly created: boolean;
}

export type CommandStdio = "inherit" | "pipe";

export interface CommandOptions {
  readonly args: ReadonlyArray<string>;
  readonly command: string;
  readonly cwd: string;
  readonly environment?: Record<string, string | undefined>;
  readonly stdio?: CommandStdio;
}

export class StackConfigurationError extends Schema.TaggedError<StackConfigurationError>()(
  "StackConfigurationError",
  { message: Schema.String },
) {}

export class StackRegistryError extends Schema.TaggedError<StackRegistryError>()(
  "StackRegistryError",
  { message: Schema.String },
) {}

export class StackCommandError extends Schema.TaggedError<StackCommandError>()(
  "StackCommandError",
  {
    command: Schema.String,
    exitCode: Schema.Number,
    message: Schema.String,
  },
) {}

export class StackPortUnavailableError extends Schema.TaggedError<StackPortUnavailableError>()(
  "StackPortUnavailableError",
  {
    port: Schema.Number,
    message: Schema.String,
  },
) {}

export class StackProcessError extends Schema.TaggedError<StackProcessError>()(
  "StackProcessError",
  {
    code: Schema.optional(Schema.String),
    message: Schema.String,
    operation: Schema.Literal("probe", "signal", "verify"),
    pid: Schema.Number,
  },
) {}

export class StackTmuxError extends Schema.TaggedError<StackTmuxError>()("StackTmuxError", {
  message: Schema.String,
  operation: Schema.Literal("attach", "capture", "create", "inspect", "kill", "respawn", "switch"),
  target: Schema.String,
}) {}

export type StackError =
  | StackConfigurationError
  | StackRegistryError
  | StackCommandError
  | StackPortUnavailableError
  | StackProcessError
  | StackTmuxError;
