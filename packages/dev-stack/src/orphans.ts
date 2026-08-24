import { dirname } from "node:path";
import { FileSystem } from "@effect/platform";
import { Effect, Schema } from "effect";
import { createAliasName, STACK_ALIAS_SERVICES } from "#identity";
import { readCommand, runCommand } from "#process";
import { StackConfigurationError, type StackLease, type StackRuntime } from "#types";

const ComposeProjectList = Schema.parseJson(
  Schema.Array(
    Schema.Struct({
      Name: Schema.String,
      ConfigFiles: Schema.optional(Schema.String),
    }),
  ),
);

const orphanCandidate = /^rei-[a-z0-9][a-z0-9-]*$/u;

const projectWorktree = (configFiles: string) => {
  const [firstFile] = configFiles.split(",");
  return firstFile ? dirname(firstFile) : undefined;
};

interface FindOrphanComposeProjectsOptions {
  readonly leases: ReadonlyArray<StackLease>;
  readonly reclaimable: ReadonlyArray<string>;
  readonly runtime: StackRuntime;
}

export const findOrphanComposeProjects = Effect.fn("devStack.findOrphanComposeProjects")(
  function* ({ leases, reclaimable, runtime }: FindOrphanComposeProjectsOptions) {
    const fileSystem = yield* FileSystem.FileSystem;

    const output = yield* readCommand({
      command: "docker",
      args: ["compose", "ls", "--all", "--format", "json"],
      cwd: runtime.cwd,
    }).pipe(Effect.catchTag("StackCommandError", () => Effect.succeed("[]")));
    const projects = yield* Schema.decodeUnknown(ComposeProjectList)(output).pipe(
      Effect.mapError(
        () =>
          new StackConfigurationError({
            message: "Unable to read the docker compose project list",
          }),
      ),
    );

    const stranded = new Set(reclaimable);
    const owned = new Set(leases.flatMap((lease) => [lease.projectName, lease.e2eProjectName]));
    const candidates = projects.flatMap((project) => {
      if (stranded.has(project.Name)) return [];
      if (!orphanCandidate.test(project.Name) || owned.has(project.Name)) return [];
      const worktree =
        project.ConfigFiles === undefined ? undefined : projectWorktree(project.ConfigFiles);
      return worktree === undefined ? [] : [{ name: project.Name, worktree }];
    });
    const orphaned = yield* Effect.filter(candidates, (candidate) =>
      fileSystem.exists(candidate.worktree).pipe(Effect.map((exists) => !exists)),
    );

    const strandedProjects = projects.flatMap((project) =>
      stranded.has(project.Name) ? [project.Name] : [],
    );
    return [...strandedProjects, ...orphaned.map((candidate) => candidate.name)];
  },
);

const orphanAliases = (project: string) => {
  const slug = project.replace(/^rei-/u, "");
  return STACK_ALIAS_SERVICES.map((service) => createAliasName(service, slug));
};

export const downOrphanProject = Effect.fn("devStack.downOrphanProject")(function* (
  runtime: StackRuntime,
  project: string,
) {
  const e2e = project.endsWith("-e2e");

  yield* runCommand({
    command: "docker",
    args: [
      "compose",
      "--project-name",
      project,
      "--file",
      e2e ? "compose.test.yml" : "compose.yml",
      "down",
      "--volumes",
      "--remove-orphans",
      "--timeout",
      "120",
    ],
    cwd: runtime.cwd,
  });
  if (e2e) return;

  yield* Effect.forEach(
    orphanAliases(project),
    (alias) =>
      runCommand({
        command: "pnpm",
        args: ["exec", "portless", "alias", "--remove", alias],
        cwd: runtime.cwd,
      }).pipe(Effect.catchTag("StackCommandError", () => Effect.void)),
    { discard: true },
  );
});
