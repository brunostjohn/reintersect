import type { WorkspaceConfiguration } from "./codingWorkspaceConfiguration";
import { Array, HashSet, Option, Schema } from "effect";

export const WORKSPACE_TOOL_NAMES = ["node", "npm", "pnpm", "yarn", "bun", "python", "uv"] as const;
export const MAX_WORKSPACE_DOCKER_IMAGES = 16;

export const WorkspaceToolNameSchema = Schema.Literal(...WORKSPACE_TOOL_NAMES).pipe(
  Schema.annotations({
    description:
      "Tool required by the workspace. Versions come from repository-native pins unless versions supplies the same pinned value.",
  }),
);

export const WorkspaceDockerImageSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(256),
  Schema.annotations({
    description:
      "Docker image reference such as postgres:17. Setup pulls it; scripts still start their own containers.",
  }),
);

const ShellCommandSchema = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(8192),
  Schema.annotations({ description: "Shell command run from the repository root." }),
);

const ScriptIdSchema = Schema.String.pipe(
  Schema.pattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/),
  Schema.annotations({ description: "ID of a command declared in the same phase." }),
);

const ScriptRequirementsSchema = Schema.Struct({
  tools: Schema.optional(
    Schema.Array(WorkspaceToolNameSchema).pipe(
      Schema.maxItems(WORKSPACE_TOOL_NAMES.length),
      Schema.annotations({
        description: "Tools this command waits for. An empty array waits for none.",
      }),
    ),
  ),
  images: Schema.optional(
    Schema.Array(WorkspaceDockerImageSchema).pipe(
      Schema.maxItems(MAX_WORKSPACE_DOCKER_IMAGES),
      Schema.annotations({
        description:
          "Docker images this command waits for. Declaring one pulls it. An empty array waits for none.",
      }),
    ),
  ),
}).pipe(
  Schema.annotations({
    description:
      "Wait only for these tools and images. Omitted arrays mean none. Omit requires entirely to retain the phase's default prerequisites.",
  }),
);

export const WorkspaceScriptSchema = Schema.Union(
  ShellCommandSchema,
  Schema.Struct({
    command: ShellCommandSchema,
    id: Schema.optional(
      ScriptIdSchema.pipe(
        Schema.annotations({ description: "Optional name for another command's after reference." }),
      ),
    ),
    after: Schema.optional(
      Schema.Array(ScriptIdSchema).pipe(
        Schema.maxItems(32),
        Schema.annotations({
          description:
            "Command IDs from this phase. Replaces default ordering; [] starts independently. Omit to wait for every preceding entry.",
        }),
      ),
    ),
    requires: Schema.optional(ScriptRequirementsSchema),
  }).pipe(
    Schema.annotations({
      description:
        "Single command with an optional ID, explicit dependencies, and required resources.",
    }),
  ),
  Schema.Struct({
    parallel: Schema.Array(ShellCommandSchema).pipe(
      Schema.minItems(1),
      Schema.maxItems(32),
      Schema.annotations({
        description:
          "Commands that start together. Every one of them finishes before later ordered entries run.",
      }),
    ),
    requires: Schema.optional(ScriptRequirementsSchema),
  }).pipe(Schema.annotations({ description: "Group of commands run in parallel." })),
).pipe(
  Schema.annotations({
    description:
      "Setup command: a shell command string, a command object, or a parallel group. Strings and entries without after wait for every preceding entry in the phase.",
  }),
);

export const WorkspaceScriptsSchema = Schema.Array(WorkspaceScriptSchema).pipe(Schema.maxItems(32));

export type WorkspaceScript = Schema.Schema.Type<typeof WorkspaceScriptSchema>;
export type WorkspaceScriptRequirements = Schema.Schema.Type<typeof ScriptRequirementsSchema>;

export interface NormalizedWorkspaceScript {
  readonly commands: ReadonlyArray<string>;
  readonly id?: string;
  readonly after?: ReadonlyArray<string>;
  readonly requires?: WorkspaceScriptRequirements;
}

export const normalizeWorkspaceScripts = (
  entries: ReadonlyArray<WorkspaceScript>,
): ReadonlyArray<NormalizedWorkspaceScript> =>
  Array.map(entries, (entry) => {
    if (typeof entry === "string") return { commands: [entry] };
    if ("parallel" in entry) return { commands: entry.parallel, requires: entry.requires };

    return {
      commands: [entry.command],
      id: entry.id,
      after: entry.after,
      requires: entry.requires,
    };
  });

export const workspaceScriptResources = (configuration: WorkspaceConfiguration) => {
  const scripts = normalizeWorkspaceScripts([
    ...(configuration.toolchain?.setup ?? []),
    ...(configuration.workspace?.init ?? []),
  ]);

  return {
    tools: Array.dedupe([
      ...(configuration.toolchain?.tools ?? []),
      ...Array.flatMap(scripts, ({ requires }) => requires?.tools ?? []),
    ]),
    images: Array.dedupe([
      ...(configuration.docker?.images ?? []),
      ...Array.flatMap(scripts, ({ requires }) => requires?.images ?? []),
    ]),
  };
};

interface ScriptDependencyNode {
  readonly index: number;
  readonly dependencies: ReadonlyArray<number>;
}

const hasCycle = (pending: ReadonlyArray<ScriptDependencyNode>): boolean => {
  if (pending.length === 0) return false;

  const remaining = HashSet.fromIterable(Array.map(pending, ({ index }) => index));
  const blocked = Array.filter(pending, ({ dependencies }) =>
    Array.some(dependencies, (dependency) => HashSet.has(remaining, dependency)),
  );

  return blocked.length === pending.length || hasCycle(blocked);
};

export const workspaceScriptDependencyIssue = (entries: ReadonlyArray<WorkspaceScript>) => {
  const scripts = normalizeWorkspaceScripts(entries);
  const ids = Array.filterMap(scripts, ({ id }) => Option.fromNullable(id));

  if (Array.dedupe(ids).length !== ids.length) return "Command IDs must be unique within a phase.";
  if (
    Array.some(scripts, ({ after }) => Array.some(after ?? [], (id) => !Array.contains(ids, id)))
  ) {
    return "Command dependencies must reference explicit IDs within the same phase.";
  }

  const nodes = Array.map(scripts, ({ after }, index) => ({
    index,
    dependencies:
      after === undefined
        ? Array.map(Array.take(scripts, index), (_, precedingIndex) => precedingIndex)
        : Array.map(after, (id) => scripts.findIndex((script) => script.id === id)),
  }));

  return hasCycle(nodes)
    ? "Command dependencies must not contain cycles or self-dependencies."
    : undefined;
};
