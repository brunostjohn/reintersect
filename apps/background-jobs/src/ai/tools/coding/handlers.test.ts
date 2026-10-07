import type { OpenedRepository, PullRequestResult } from "./schemas";
import { describe, expect, it } from "@effect/vitest";
import { CurrentUser, S3Service } from "@reintersect/effect/services";
import { Chunk, Effect, Layer, Stream } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";
import { CodingConversationContext } from "./context";
import { CodingCommitRejectedError, CodingGithubUnavailableError } from "./errors";
import {
  EditFileLive,
  normalizeCodingToolFailure,
  OpenRepositoryStreamLive,
  ReadFileLive,
  SubmitDraftPullRequestStreamLive,
} from "./handlers";

const input = {
  repositoryId: "123",
  title: "Fix command streaming",
  body: "## Summary\n\nKeeps command output visible while a turn is running.",
};

const pullRequest = (status: PullRequestResult["status"]): PullRequestResult => ({
  repository: "acme/widget",
  number: 42,
  title: input.title,
  url: "https://github.com/acme/widget/pull/42",
  draft: true,
  state: "open",
  branch: "reintersect/fix-command-streaming",
  status,
});

interface StoredPullRequest {
  readonly pullRequestNumber: number | null;
  readonly pullRequestUrl: string | null;
}

const workspaceLayer = (
  stored: StoredPullRequest,
  submit: Effect.Effect<PullRequestResult, CodingCommitRejectedError>,
) =>
  Layer.mergeAll(
    Layer.succeed(CodingWorkspace, {
      repository: () =>
        Effect.succeed({
          repo: {
            owner: "acme",
            name: "widget",
            branchName: "reintersect/fix-command-streaming",
            ...stored,
          },
          sandbox: {},
        }),
      submitDraftPullRequest: () => submit,
    } as unknown as CodingWorkspace),
    Layer.mock(S3Service, { _tag: S3Service.key, agentAttachmentsBucket: "agent-attachments" }),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );

const collect = Effect.gen(function* () {
  const stream = yield* SubmitDraftPullRequestStreamLive(input);

  return Chunk.toReadonlyArray(yield* Stream.runCollect(stream));
});

const fileContent = "const a = 1;\nconst b = 2;\n";
const EDITED_PATH = "/reintersect/sandbox/repositories/acme-widget/src/a.ts";

const editWorkspaceLayer = (
  written: Array<{ readonly content: string; readonly expectedHash?: string }>,
) =>
  Layer.mergeAll(
    Layer.succeed(CodingWorkspace, {
      readFile: () =>
        Effect.succeed({ content: fileContent, display: EDITED_PATH, hash: "hash-1" }),
      writeFile: (options: { readonly content: string; readonly expectedHash?: string }) =>
        Effect.sync(() => {
          written.push({ content: options.content, expectedHash: options.expectedHash });

          return { operation: "edit", changes: [], summary: "+2 -2" };
        }),
    } as unknown as CodingWorkspace),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );

describe("EditFileLive", () => {
  it.effect("writes every edit once against the content that was read", () =>
    Effect.gen(function* () {
      const written: Array<{ readonly content: string; readonly expectedHash?: string }> = [];

      yield* EditFileLive({
        path: "src/a.ts",
        expectedHash: "hash-1",
        edits: [
          { oldText: "const b = 2;", newText: "const b = 20;" },
          { oldText: "const a = 1;", newText: "const a = 10;" },
        ],
      }).pipe(Effect.scoped, Effect.provide(editWorkspaceLayer(written)));

      expect(written).toStrictEqual([
        { content: "const a = 10;\nconst b = 20;\n", expectedHash: "hash-1" },
      ]);
    }),
  );

  it.effect("fails before writing and names the offending edit", () =>
    Effect.gen(function* () {
      const written: Array<{ readonly content: string; readonly expectedHash?: string }> = [];
      const error = yield* EditFileLive({
        path: "src/a.ts",
        expectedHash: "hash-1",
        edits: [
          { oldText: "const a = 1;", newText: "const a = 10;" },
          { oldText: "const z = 9;", newText: "" },
        ],
      }).pipe(Effect.scoped, Effect.provide(editWorkspaceLayer(written)), Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "EDIT_TARGET_NOT_FOUND",
        editIndex: 1,
        currentHash: "hash-1",
      });
      expect(written).toHaveLength(0);
    }),
  );

  it.effect("reports the display path of the file the edit was planned against", () =>
    Effect.gen(function* () {
      const error = yield* EditFileLive({
        path: "src/a.ts",
        expectedHash: "hash-1",
        edits: [{ oldText: "const z = 9;", newText: "" }],
      }).pipe(Effect.scoped, Effect.provide(editWorkspaceLayer([])), Effect.flip);

      expect(error).toMatchObject({ code: "EDIT_TARGET_NOT_FOUND", path: EDITED_PATH });
    }),
  );
});

describe("SubmitDraftPullRequestStreamLive", () => {
  it.effect("emits the stored draft as a preliminary update before the final result", () =>
    Effect.gen(function* () {
      const values = yield* collect;

      expect(values).toEqual([pullRequest("updated"), pullRequest("updated")]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        workspaceLayer(
          { pullRequestNumber: 42, pullRequestUrl: "https://github.com/acme/widget/pull/42" },
          Effect.succeed(pullRequest("updated")),
        ),
      ),
    ),
  );

  it.effect("emits only the created result when no draft is stored yet", () =>
    Effect.gen(function* () {
      const values = yield* collect;

      expect(values).toEqual([pullRequest("created")]);
    }).pipe(
      Effect.scoped,
      Effect.provide(
        workspaceLayer(
          { pullRequestNumber: null, pullRequestUrl: null },
          Effect.succeed(pullRequest("created")),
        ),
      ),
    ),
  );

  it.effect("fails the stream with the normalized publication failure", () =>
    Effect.gen(function* () {
      const error = yield* collect.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "COMMIT_FAILED",
        message: "Commit repository changes before publishing the semantic branch.",
        suggestedRecovery: "Fix what the output reports, then commit again.",
      });
    }).pipe(
      Effect.scoped,
      Effect.provide(
        workspaceLayer(
          { pullRequestNumber: null, pullRequestUrl: null },
          Effect.fail(
            new CodingCommitRejectedError({
              message: "Commit repository changes before publishing the semantic branch.",
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("keeps the recovery the failure carries instead of the one its code maps to", () =>
    Effect.gen(function* () {
      const error = yield* collect.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "COMMIT_FAILED",
        suggestedRecovery: "Stage the untracked files, then commit again.",
      });
    }).pipe(
      Effect.scoped,
      Effect.provide(
        workspaceLayer(
          { pullRequestNumber: null, pullRequestUrl: null },
          Effect.fail(
            new CodingCommitRejectedError({
              message: "Commit repository changes before publishing the semantic branch.",
              suggestedRecovery: "Stage the untracked files, then commit again.",
            }),
          ),
        ),
      ),
    ),
  );

  it.effect("takes the code the failure declares over the message it carries", () =>
    Effect.gen(function* () {
      const error = yield* collect.pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "INVALID_COMMIT_MESSAGE",
        suggestedRecovery: "Write the message as type(scope): summary, then commit again.",
      });
    }).pipe(
      Effect.scoped,
      Effect.provide(
        workspaceLayer(
          { pullRequestNumber: null, pullRequestUrl: null },
          Effect.fail(
            new CodingCommitRejectedError({
              code: "INVALID_COMMIT_MESSAGE",
              message: "Every published commit must use a valid Conventional Commit message.",
            }),
          ),
        ),
      ),
    ),
  );
});

const ATTACHMENT_ROOT = "/mnt/reintersect-attachments";

const attachmentWorkspaceLayer = (content: string) =>
  Layer.mergeAll(
    Layer.succeed(CodingWorkspace, {
      filePath: ({ path }: { readonly path: string }) =>
        Effect.succeed({
          sandbox: {
            readFile: () => Effect.succeed(content),
            executeCommand: () =>
              Effect.succeed({ exitCode: 0, stdout: "2048\n", stderr: "", output: "2048\n" }),
          },
          absolute: path,
          canonical: path,
          display: path,
          relative: path.slice(`${ATTACHMENT_ROOT}/`.length),
        }),
      readFile: () =>
        Effect.succeed({ content, display: "/reintersect/sandbox/src/a.ts", hash: "hash-1" }),
    } as unknown as CodingWorkspace),
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
  );

const readAttachment = (path: string, range?: { startLine: number; endLine: number }) =>
  ReadFileLive({ path, ...range });

describe("ReadFileLive on a mounted attachment", () => {
  it.effect("reads a text attachment and honours the line range", () =>
    Effect.gen(function* () {
      const result = yield* readAttachment(`${ATTACHMENT_ROOT}/user-1/file-1-notes.md`, {
        startLine: 2,
        endLine: 2,
      });

      expect(result).toMatchObject({
        path: `${ATTACHMENT_ROOT}/user-1/file-1-notes.md`,
        content: "second",
        mediaType: "text/markdown",
        totalLines: 3,
        truncated: true,
      });
    }).pipe(Effect.scoped, Effect.provide(attachmentWorkspaceLayer("first\nsecond\nthird"))),
  );

  it.effect("hands an image back as native media with no text content", () =>
    Effect.gen(function* () {
      const result = yield* readAttachment(`${ATTACHMENT_ROOT}/user-1/file-1-shot.png`);

      expect(result).toMatchObject({
        content: "",
        mediaType: "image/png",
        bytes: 2048,
        totalLines: 0,
        truncated: false,
      });
    }).pipe(Effect.scoped, Effect.provide(attachmentWorkspaceLayer("ignored"))),
  );

  it.effect("hands a PDF back as native media", () =>
    Effect.gen(function* () {
      const result = yield* readAttachment(`${ATTACHMENT_ROOT}/user-1/file-1-brief.pdf`);

      expect(result).toMatchObject({ content: "", mediaType: "application/pdf", bytes: 2048 });
    }).pipe(Effect.scoped, Effect.provide(attachmentWorkspaceLayer("ignored"))),
  );

  it.effect("refuses a media type it cannot render for the model", () =>
    Effect.gen(function* () {
      const error = yield* readAttachment(`${ATTACHMENT_ROOT}/user-1/file-1-bundle.zip`).pipe(
        Effect.flip,
      );

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "UNSUPPORTED_MEDIA",
        suggestedRecovery: "Inspect the file with a shell command instead.",
      });
    }).pipe(Effect.scoped, Effect.provide(attachmentWorkspaceLayer("ignored"))),
  );

  it.effect("reads a workspace file and returns its display path", () =>
    Effect.gen(function* () {
      const result = yield* readAttachment("src/a.ts");

      expect(result).toMatchObject({
        path: "/reintersect/sandbox/src/a.ts",
        content: "ignored",
      });
    }).pipe(Effect.scoped, Effect.provide(attachmentWorkspaceLayer("ignored"))),
  );
});

describe("OpenRepositoryStreamLive", () => {
  it.effect(
    "forwards explicit bypass and preserves compact cache results in the final event",
    () => {
      const inputs: Array<unknown> = [];
      const opened: OpenedRepository = {
        repositoryId: "123",
        fullName: "acme/widget",
        defaultBranch: "main",
        branch: "reintersect/fix-command-streaming",
        workDir: "/reintersect/sandbox/repositories/acme-widget",
        cacheBypassed: true,
        cache: [{ cacheName: "build", state: "skipped", reason: "model_bypass" }],
      };
      const layer = Layer.mergeAll(
        Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
        Layer.succeed(CodingConversationContext, { conversationId: "conversation-1" }),
        Layer.succeed(CodingWorkspace, {
          listRepositories: () =>
            Effect.succeed({
              repositories: [
                { repositoryId: "123", fullName: "acme/widget", defaultBranch: "main" },
              ],
              source: "github",
            }),
          openRepository: (
            openOptions: unknown,
            progress: (setup: NonNullable<OpenedRepository["setup"]>) => Effect.Effect<void>,
          ) =>
            Effect.gen(function* () {
              inputs.push(openOptions);
              yield* progress({
                taskId: "task-1",
                state: "running",
                durationMilliseconds: 1,
                steps: [],
                warnings: [],
              });
              return opened;
            }),
        } as unknown as CodingWorkspace),
      );
      const options = {
        repositoryId: "123",
        branchName: "reintersect/fix-command-streaming",
        bypassCache: true,
      };

      return Effect.gen(function* () {
        const stream = yield* OpenRepositoryStreamLive(options);
        const events = Chunk.toReadonlyArray(yield* Stream.runCollect(stream));
        expect(inputs).toEqual([options]);
        expect(events.at(-1)).toEqual(opened);
        expect(events[0]?.cacheBypassed).toBe(true);
        expect(events[0]?.setup).toMatchObject({ taskId: "task-1", state: "running" });
      }).pipe(Effect.scoped, Effect.provide(layer));
    },
  );
});

describe("GitHub failure codes", () => {
  it.effect("keeps a disconnected workspace out of the retry loop", () =>
    Effect.gen(function* () {
      const error = yield* normalizeCodingToolFailure(
        Effect.fail(
          new CodingGithubUnavailableError({
            operation: "look up this workspace's GitHub connection",
            code: "GITHUB_NOT_CONNECTED",
            message: "Connect GitHub to this workspace before working with repositories.",
          }),
        ),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "GITHUB_NOT_CONNECTED",
        suggestedRecovery:
          "Tell the user this workspace has no active GitHub connection and stop. Retrying will not help until they connect GitHub in workspace settings.",
      });
    }),
  );

  it.effect("keeps an unreachable GitHub retryable", () =>
    Effect.gen(function* () {
      const error = yield* normalizeCodingToolFailure(
        Effect.fail(
          new CodingGithubUnavailableError({
            operation: "list the repositories it can access",
            message: "GitHub couldn't list the repositories it can access.",
          }),
        ),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "CodingActionableError",
        code: "GITHUB_UNAVAILABLE",
        suggestedRecovery: "Try again in a moment. If GitHub keeps failing, check its status page.",
      });
    }),
  );
});
