import type {
  CodingReviewFileQuery,
  CodingReviewFileResponse,
  CodingReviewPatchesRequest,
  CodingReviewPatchesResponse,
  CodingReviewQuery,
  CodingReviewResponse,
} from "@reintersect/effect/codingReview";
import {
  ReviewProgramDiff,
  ReviewProgramFile,
  ReviewProgramPatches,
} from "@reintersect/effect/codingReviewProgram";
import { Effect, Either, Match, Option } from "effect";
import { storedPatches, storedReview } from "#routes/chatCodingReviewStored";
import {
  decodeProgramOutput,
  listedRepositories,
  reviewWorkspace,
  runReview,
  unavailable,
} from "#routes/chatCodingReviewWorkspace";

export const codingReview = Effect.fn("chat.codingReview")(function* (
  conversationId: string,
  query: CodingReviewQuery,
) {
  const scope = query.scope ?? "branch";
  const workspace = yield* reviewWorkspace(conversationId, query.repositoryId);

  if (Either.isLeft(workspace)) return workspace.left satisfies CodingReviewResponse;
  if (scope === "commit" && query.commit === undefined) return unavailable("commitNotFound");

  const { state, sandboxName, repositories, repository } = workspace.right;

  yield* Effect.annotateCurrentSpan({ "review.scope": scope, "review.sandbox_state": state });

  if (state === "Expired") return unavailable("sandboxNotRunning");
  if (state !== "Running") {
    return scope === "branch"
      ? yield* storedReview({
          repositoryRowId: repository.id,
          repositoryId: repository.githubRepositoryId,
          repositories: listedRepositories(repositories),
        })
      : unavailable("sandboxNotRunning");
  }

  const stdout = yield* runReview(
    { sandboxName, cwd: repository.localPath },
    {
      command: "diff",
      input: {
        scope,
        defaultBranch: repository.defaultBranch,
        baseSha: repository.baseSha,
        commit: query.commit,
        known: query.known,
      },
    },
  );

  if (Option.isNone(stdout)) return unavailable("sandboxNotRunning");

  return Match.value(yield* decodeProgramOutput(ReviewProgramDiff, stdout.value)).pipe(
    Match.tag("NoRepository", () => unavailable("noRepository")),
    Match.tag("CommitNotFound", () => unavailable("commitNotFound")),
    Match.tag(
      "Unchanged",
      ({ revision }) => ({ _tag: "Unchanged", revision }) satisfies CodingReviewResponse,
    ),
    Match.tag(
      "Diff",
      ({ head, base, commits, files, truncated, revision }) =>
        ({
          _tag: "Ready",
          repositories: listedRepositories(repositories),
          repositoryId: repository.githubRepositoryId,
          scope,
          commit: query.commit ?? null,
          head,
          base,
          commits,
          files,
          truncated,
          revision,
        }) satisfies CodingReviewResponse,
    ),
    Match.exhaustive,
  );
});

export const codingReviewPatches = Effect.fn("chat.codingReviewPatches")(function* (
  conversationId: string,
  request: CodingReviewPatchesRequest,
) {
  const workspace = yield* reviewWorkspace(conversationId, request.repositoryId);

  if (Either.isLeft(workspace)) return workspace.left satisfies CodingReviewPatchesResponse;
  if (request.scope === "commit" && request.commit === undefined) {
    return unavailable("commitNotFound");
  }

  const { state, sandboxName, repository } = workspace.right;

  yield* Effect.annotateCurrentSpan({
    "review.scope": request.scope,
    "review.sandbox_state": state,
    "review.files": request.files.length,
  });

  if (state === "Expired") return unavailable("sandboxNotRunning");
  if (state !== "Running") {
    return request.scope === "branch"
      ? yield* storedPatches({
          repositoryRowId: repository.id,
          paths: request.files.map(({ path }) => path),
        })
      : unavailable("sandboxNotRunning");
  }

  const stdout = yield* runReview(
    { sandboxName, cwd: repository.localPath },
    {
      command: "patches",
      input: {
        scope: request.scope,
        defaultBranch: repository.defaultBranch,
        baseSha: repository.baseSha,
        commit: request.commit,
        files: request.files,
      },
    },
  );

  if (Option.isNone(stdout)) return unavailable("sandboxNotRunning");

  return Match.value(yield* decodeProgramOutput(ReviewProgramPatches, stdout.value)).pipe(
    Match.tag("NoRepository", () => unavailable("noRepository")),
    Match.tag("CommitNotFound", () => unavailable("commitNotFound")),
    Match.tag(
      "Patches",
      ({ files }) => ({ _tag: "Patches", files }) satisfies CodingReviewPatchesResponse,
    ),
    Match.exhaustive,
  );
});

export const codingReviewFile = Effect.fn("chat.codingReviewFile")(function* (
  conversationId: string,
  query: CodingReviewFileQuery,
) {
  const workspace = yield* reviewWorkspace(conversationId, query.repositoryId);

  if (Either.isLeft(workspace)) return workspace.left satisfies CodingReviewFileResponse;
  if (query.scope === "commit" && query.commit === undefined) {
    return unavailable("commitNotFound");
  }

  const { state, sandboxName, repository } = workspace.right;

  if (state !== "Running") return unavailable("sandboxNotRunning");

  const stdout = yield* runReview(
    { sandboxName, cwd: repository.localPath },
    {
      command: "file",
      input: {
        scope: query.scope,
        defaultBranch: repository.defaultBranch,
        baseSha: repository.baseSha,
        commit: query.commit,
        path: query.path,
        previousPath: query.previousPath,
      },
    },
  );

  if (Option.isNone(stdout)) return unavailable("sandboxNotRunning");

  return Match.value(yield* decodeProgramOutput(ReviewProgramFile, stdout.value)).pipe(
    Match.tag("NoRepository", () => unavailable("noRepository")),
    Match.tag("CommitNotFound", () => unavailable("commitNotFound")),
    Match.tag(
      "Contents",
      ({ oldContents, newContents }) =>
        ({ _tag: "Contents", oldContents, newContents }) satisfies CodingReviewFileResponse,
    ),
    Match.exhaustive,
  );
});
