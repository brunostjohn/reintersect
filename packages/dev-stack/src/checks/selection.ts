import { join, relative } from "node:path";
import { FileSystem } from "@effect/platform";
import { Array, Effect, Schema } from "effect";
import {
  affectedSourceReadingTest,
  isDocumentation,
  needsFullTests,
  ownerOf,
  supportsRelated,
} from "#checks/rules";
import { type CheckSelection, Manifest, type SelectChecksOptions, Workspace } from "#checks/types";
import { readCommand, runCommandResult } from "#process";
import { StackConfigurationError } from "#types";

export const selectChecks = Effect.fn("checks.select")(function* (options: SelectChecksOptions) {
  const fs = yield* FileSystem.FileSystem;

  const cwd = yield* fs.realPath(options.cwd);
  const listProjects = (filters: readonly string[]) =>
    readCommand({
      command: "pnpm",
      args: [...filters, "-r", "list", "--depth=-1", "--json"],
      cwd,
    }).pipe(Effect.flatMap(Schema.decodeUnknown(Schema.parseJson(Schema.Array(Workspace)))));
  const workspaces = yield* listProjects([]);
  const projects = yield* Effect.forEach(
    workspaces.filter((project) => project.path !== cwd),
    (project) =>
      fs.readFileString(join(project.path, "package.json")).pipe(
        Effect.flatMap(Schema.decodeUnknown(Schema.parseJson(Manifest))),
        Effect.map((manifest) => ({
          ...project,
          directory: relative(cwd, project.path),
          scripts: manifest.scripts,
        })),
      ),
  );
  const mergeBase = yield* runCommandResult({
    command: "git",
    args: ["merge-base", options.base, "HEAD"],
    cwd,
  });
  const base = mergeBase.stdout.trim();

  if (options.full || mergeBase.exitCode !== 0 || !base) {
    return {
      base: options.base,
      changed: [],
      related: [],
      full: projects.map((project) => project.name),
      projects,
      reasons: [
        options.full ? "Full run requested" : `Cannot resolve merge-base with ${options.base}`,
      ],
    } satisfies CheckSelection;
  }

  const gitFiles = (args: readonly string[]) =>
    runCommandResult({ command: "git", args, cwd }).pipe(
      Effect.flatMap((result) =>
        result.exitCode === 0
          ? Effect.succeed(result.stdout.split("\0").filter(Boolean))
          : Effect.fail(
              new StackConfigurationError({ message: `git ${args[0]} failed: ${result.stderr}` }),
            ),
      ),
    );
  const changed = Array.dedupe(
    (yield* Effect.all([
      gitFiles(["diff", "--no-renames", "--name-only", "-z", base, "--"]),
      gitFiles(["ls-files", "--others", "--exclude-standard", "-z"]),
    ])).flat(),
  ).filter((file) => !isDocumentation(file));
  const deleted = yield* Effect.filter(changed, (file) =>
    fs.exists(join(cwd, file)).pipe(Effect.map((exists) => !exists)),
  );
  const unknown = changed.filter((file) => !ownerOf(file, projects));

  if (unknown.length) {
    return {
      base,
      changed,
      related: [],
      full: projects.map((project) => project.name),
      projects,
      reasons: [
        ...deleted.map((file) => `Deleted: ${file}`),
        ...unknown.map((file) => `Shared input: ${file}`),
      ],
    } satisfies CheckSelection;
  }

  const consumersOf = (files: readonly string[]) => {
    const names = Array.dedupe(
      files.flatMap((file) => {
        const owner = ownerOf(file, projects);
        return owner ? [owner.name] : [];
      }),
    );
    return names.length
      ? listProjects(names.flatMap((name) => ["--filter", `...${name}`])).pipe(
          Effect.map((consumers) => consumers.map((project) => project.name)),
        )
      : Effect.succeed([]);
  };
  const affected = yield* consumersOf(changed);
  const broadInputs = changed.filter((file) => {
    const owner = ownerOf(file, projects);
    return owner && needsFullTests(file, owner);
  });
  const full = yield* consumersOf([...broadInputs, ...deleted]);
  const tracked =
    options.tests && changed.length
      ? yield* gitFiles(["ls-files", "--cached", "--others", "--exclude-standard", "-z"])
      : [];
  const readers = yield* Effect.filter(
    Array.dedupe(tracked).filter(
      (file) =>
        /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) &&
        !file.includes("/e2e/") &&
        !deleted.includes(file),
    ),
    (file) =>
      fs
        .readFileString(join(cwd, file))
        .pipe(Effect.map((source) => affectedSourceReadingTest({ file, source, changed }))),
  );
  const readerOwners = readers.flatMap((file) => {
    const owner = ownerOf(file, projects);
    return owner ? [owner.name] : [];
  });
  const selected = new Set([
    ...affected,
    ...readerOwners,
    ...(changed.some((file) => file.startsWith("apps/backend/src/"))
      ? ["@reintersect/dev-stack"]
      : []),
  ]);
  const selectedProjects = projects.filter((project) => selected.has(project.name));
  const unsupported = selectedProjects.filter(
    (project) => project.scripts.test && !supportsRelated(project, changed),
  );

  return {
    base,
    changed,
    related: [...changed.filter((file) => !deleted.includes(file)), ...readers].map((file) =>
      join(cwd, file),
    ),
    full: Array.dedupe([...full, ...unsupported.map((project) => project.name)]),
    projects: selectedProjects,
    reasons: [
      ...deleted.map((file) => `Deleted: ${file}`),
      ...broadInputs.map((file) => `Full tests for input and consumers: ${file}`),
      ...unsupported.map(
        (project) => `Full tests across runner or bundle boundary: ${project.name}`,
      ),
    ],
  } satisfies CheckSelection;
});
