import type { PushRepository } from "./codingWorkspacePushTypes";
import { Array, Effect, HashSet, Option, pipe } from "effect";
import { ISOLATED_GIT } from "./codingWorkspaceGitIsolation";
import { environmentFailure, shellQuote } from "./codingWorkspaceHelpers";

const UPSTREAM_PATCH_LIMIT = 1000;
const PATCH_LOG = `${ISOLATED_GIT} log -p --no-color --no-ext-diff --no-textconv --format='commit %H'`;

const patchLines = (output: string) =>
  Array.filterMap(output.split("\n"), (line) => {
    const [patchId = "", sha = ""] = line.trim().split(/\s+/u);

    return patchId === "" || sha === "" ? Option.none() : Option.some({ patchId, sha });
  });

const patchIds = Effect.fn("codingWorkspace.pushPatchIds")(function* (
  repository: PushRepository,
  revisions: ReadonlyArray<string>,
) {
  const listed = yield* repository.sandbox
    .runCommand({
      command: "/bin/bash",
      args: [
        "-c",
        `${PATCH_LOG} ${Array.map(revisions, shellQuote).join(" ")} -- | ${ISOLATED_GIT} patch-id --stable`,
      ],
      cwd: repository.localPath,
    })
    .pipe(environmentFailure("compare this push with the branch on GitHub"));

  return listed.exitCode === 0 ? patchLines(listed.stdout) : [];
});

interface CarriedCommitsOptions {
  readonly candidates: ReadonlyArray<string>;
  readonly upstream: ReadonlyArray<string>;
  readonly boundary: ReadonlyArray<string>;
}

export const carriedCommits = Effect.fn("codingWorkspace.pushCarriedCommits")(function* (
  repository: PushRepository,
  { candidates, upstream, boundary }: CarriedCommitsOptions,
) {
  if (Array.isEmptyReadonlyArray(candidates) || Array.isEmptyReadonlyArray(upstream)) {
    return HashSet.empty<string>();
  }

  const published = yield* patchIds(repository, [
    `--max-count=${UPSTREAM_PATCH_LIMIT}`,
    ...upstream,
    "--not",
    ...boundary,
  ]);
  const rewritten = yield* patchIds(repository, ["--no-walk=unsorted", ...candidates]);
  const publishedPatches = HashSet.fromIterable(Array.map(published, ({ patchId }) => patchId));

  return pipe(
    rewritten,
    Array.filter(({ patchId }) => HashSet.has(publishedPatches, patchId)),
    Array.map(({ sha }) => sha),
    HashSet.fromIterable,
  );
});
