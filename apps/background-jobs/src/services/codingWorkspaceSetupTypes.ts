import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type { CodingWorkspaceCacheResult } from "./codingWorkspaceCache";
import type { WorkspaceConfiguration } from "./codingWorkspaceConfiguration";
import { type Effect, Schema } from "effect";

export class CodingWorkspaceSetupError extends Schema.TaggedError<CodingWorkspaceSetupError>()(
  "CodingWorkspaceSetupError",
  {
    message: Schema.String,
    operation: Schema.String,
    command: Schema.optional(Schema.String),
    output: Schema.optional(Schema.String),
  },
) {}

export interface WorkspaceSetupTarget {
  readonly bypassCache?: boolean;
  readonly onProgress?: (steps: ReadonlyArray<WorkspaceSetupStep>) => Effect.Effect<void>;
  readonly repositoryId: string;
  readonly repositoryPath: string;
  readonly sandbox: VercelSandboxInstance;
  readonly workspaceId: string;
}

export interface WorkspaceSetupStep {
  readonly command: string;
  readonly output: string;
  readonly state: "running" | "completed" | "failed";
}

export interface WorkspaceSetupResult {
  readonly cache: ReadonlyArray<CodingWorkspaceCacheResult>;
  readonly configuration: WorkspaceConfiguration | undefined;
  readonly steps: ReadonlyArray<WorkspaceSetupStep>;
  readonly warnings: ReadonlyArray<string>;
}

export interface SetupCommandEnvironment {
  readonly values: Readonly<Record<string, string>>;
  readonly sensitiveValues: ReadonlyArray<string>;
}
