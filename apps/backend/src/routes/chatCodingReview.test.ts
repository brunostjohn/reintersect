import type { HttpServerResponse } from "@effect/platform";
import type { VercelSandboxCommandLog } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { REVIEW_PROGRAM_PATH } from "@reintersect/effect/codingReviewProgram";
import { NotFoundError } from "@reintersect/effect/errors";
import { VercelSandbox, VercelSandboxNotFoundError } from "@reintersect/effect/services";
import { Chunk, Effect, Exit, Layer, Stream } from "effect";
import { CurrentPaid, Paid } from "#middleware/paid/definition";
import { codingReview, codingReviewFile, codingReviewPatches } from "#routes/chatCodingReview";
import { codingReviewEvents } from "#routes/chatCodingReviewEvents";

const paid = new Paid({
  paid: true,
  org: { id: "org-1", name: "Reintersect" },
  member: {
    id: "member-1",
    role: "owner",
    userId: "user-1",
    organizationId: "org-1",
    createdAt: new Date(0),
  },
  session: { userId: "user-1", activeOrganizationId: "org-1" },
  user: { id: "user-1", email: "owner@example.com" },
});

const repository = (id: string, name: string) => ({
  id: `row-${id}`,
  githubRepositoryId: id,
  owner: "acme",
  name,
  localPath: `/reintersect/sandbox/repositories/acme-${name}`,
  defaultBranch: "main",
  baseSha: `${id}-base`,
});

const REPOSITORIES = [repository("repo-1", "api"), repository("repo-2", "web")];

const PATCH =
  "diff --git a/a.ts b/a.ts\nindex 1..2 100644\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-a\n+b\n";

const SUMMARY = {
  path: "a.ts",
  previousPath: null,
  status: "modified",
  binary: false,
  additions: 1,
  deletions: 1,
  lines: 3,
  bytes: PATCH.length,
  hash: "d".repeat(40),
};

const DIFF = {
  _tag: "Diff",
  revision: "a".repeat(40),
  head: "feature",
  base: "origin/main",
  commits: [],
  files: [SUMMARY],
  truncated: false,
};

const SNAPSHOT = {
  head: "feature",
  base: "origin/main",
  commits: [{ sha: "c".repeat(40), shortSha: "ccccccc", subject: "feat: warmer greeting" }],
  files: [SUMMARY],
  truncated: false,
  revision: "b".repeat(40),
  capturedAt: new Date(1_791_000_000_000),
};

interface StoredFileRow {
  readonly path: string;
  readonly hash: string;
  readonly bytes: number;
  readonly patch: string | null;
}

const STORED_FILES: ReadonlyArray<StoredFileRow> = [
  { path: "a.ts", hash: SUMMARY.hash, bytes: SUMMARY.bytes, patch: PATCH },
  { path: "huge.ts", hash: "e".repeat(40), bytes: 2 * 1024 * 1024, patch: null },
  { path: "skipped.ts", hash: "f".repeat(40), bytes: 40, patch: null },
];

interface FileRowsQuery {
  readonly where: {
    readonly snapshot: { readonly repositoryId: string };
    readonly path: { readonly in: ReadonlyArray<string> };
  };
}

interface DatabaseOptions {
  readonly conversation?: boolean;
  readonly state?: string;
  readonly repositories?: ReadonlyArray<ReturnType<typeof repository>>;
  readonly snapshots?: Readonly<Record<string, typeof SNAPSHOT>>;
  readonly storedFiles?: Readonly<Record<string, ReadonlyArray<StoredFileRow>>>;
}

const database = ({
  conversation = true,
  state,
  repositories = REPOSITORIES,
  snapshots = {},
  storedFiles = {},
}: DatabaseOptions) =>
  Layer.succeed(PrismaService, {
    memberAgentConversationCodingReviewSnapshot: {
      findUnique: ({ where }: { readonly where: { readonly repositoryId: string } }) =>
        Effect.succeed(snapshots[where.repositoryId] ?? null),
    },
    memberAgentConversationCodingReviewSnapshotFile: {
      findMany: ({ where }: FileRowsQuery) =>
        Effect.succeed(
          (storedFiles[where.snapshot.repositoryId] ?? []).filter(({ path }) =>
            where.path.in.includes(path),
          ),
        ),
    },
    memberAgentConversation: {
      findFirst: () =>
        Effect.succeed(
          conversation
            ? {
                codingSandbox:
                  state === undefined
                    ? null
                    : { state, vercelSandboxName: "sandbox-1", repositories },
              }
            : null,
        ),
    },
  } as unknown as PrismaService);

interface ProgramRun {
  readonly cwd?: string;
  readonly command: string;
  readonly args: ReadonlyArray<string>;
}

interface SandboxOptions {
  readonly outputs?: ReadonlyArray<object | string>;
  readonly logs?: ReadonlyArray<VercelSandboxCommandLog>;
  readonly missing?: boolean;
}

const stdoutOf = (output: object | string) =>
  typeof output === "string" ? output : JSON.stringify(output);

const sandbox = ({ outputs = [DIFF], logs = [], missing = false }: SandboxOptions = {}) => {
  const runs: ProgramRun[] = [];
  const stopped: string[] = [];
  const instance = {
    runCommand: (request: ProgramRun) =>
      Effect.sync(() => {
        runs.push(request);

        return {
          commandId: "command-1",
          exitCode: 0,
          output: "",
          stderr: "",
          stdout: stdoutOf(outputs[Math.min(runs.length, outputs.length) - 1] ?? ""),
        };
      }),
    startCommand: (request: ProgramRun) =>
      Effect.acquireRelease(
        Effect.sync(() => {
          runs.push(request);

          return { followLogs: Stream.fromIterable(logs) };
        }),
        () => Effect.sync(() => stopped.push(request.args[1] ?? "")),
      ),
  };
  const layer = Layer.succeed(VercelSandbox, {
    getSandboxWithoutResume: (name: string) =>
      missing
        ? Effect.fail(
            new VercelSandboxNotFoundError({
              message: "gone",
              operation: "sandbox.get",
              resourceId: name,
            }),
          )
        : Effect.succeed(instance),
  } as unknown as VercelSandbox);

  return { runs, stopped, layer };
};

const run = <A, E>(
  effect: Effect.Effect<A, E, PrismaService | VercelSandbox | CurrentPaid>,
  layers: { readonly db: Layer.Layer<PrismaService>; readonly vercel: Layer.Layer<VercelSandbox> },
) =>
  effect.pipe(
    Effect.provide(Layer.merge(layers.db, layers.vercel)),
    Effect.provideService(CurrentPaid, paid),
  );

const programInput = ({ args }: ProgramRun) =>
  JSON.parse(args[2] ?? "{}") as Record<string, unknown>;

const stdout = (...events: ReadonlyArray<object>): VercelSandboxCommandLog => ({
  stream: "stdout",
  data: events.map((event) => `${JSON.stringify(event)}\n`).join(""),
});

const sentEvents = (response: HttpServerResponse.HttpServerResponse) =>
  Effect.gen(function* () {
    if (response.body._tag !== "Stream") return [];

    const chunks = yield* Stream.runCollect(Stream.decodeText(response.body.stream));

    return Chunk.toReadonlyArray(chunks)
      .join("")
      .split("\n\n")
      .filter((frame) => frame.startsWith("data: "))
      .map((frame) => JSON.parse(frame.slice("data: ".length)) as unknown);
  });

describe("coding review", () => {
  it.effect("says why there is nothing to review before reaching the sandbox", () =>
    Effect.gen(function* () {
      const vercel = sandbox();

      const missingSandbox = yield* run(codingReview("conversation-1", {}), {
        db: database({}),
        vercel: vercel.layer,
      });
      const asleep = yield* run(codingReview("conversation-1", {}), {
        db: database({ state: "Stopped" }),
        vercel: vercel.layer,
      });
      const noCommit = yield* run(codingReview("conversation-1", { scope: "commit" }), {
        db: database({ state: "Running" }),
        vercel: vercel.layer,
      });

      expect(missingSandbox).toStrictEqual({ _tag: "Unavailable", reason: "noRepository" });
      expect(asleep).toStrictEqual({ _tag: "Unavailable", reason: "sandboxNotRunning" });
      expect(noCommit).toStrictEqual({ _tag: "Unavailable", reason: "commitNotFound" });
      expect(vercel.runs).toStrictEqual([]);
    }),
  );

  it.effect("shows the branch diff kept when the sandbox went to sleep, and only that", () =>
    Effect.gen(function* () {
      const vercel = sandbox();
      const db = database({ state: "Stopped", snapshots: { "row-repo-2": SNAPSHOT } });

      const stored = yield* run(codingReview("conversation-1", { repositoryId: "repo-2" }), {
        db,
        vercel: vercel.layer,
      });
      const knownStored = yield* run(
        codingReview("conversation-1", { repositoryId: "repo-2", known: SNAPSHOT.revision }),
        { db, vercel: vercel.layer },
      );
      const waking = yield* run(codingReview("conversation-1", { repositoryId: "repo-2" }), {
        db: database({ state: "Provisioning", snapshots: { "row-repo-2": SNAPSHOT } }),
        vercel: vercel.layer,
      });
      const otherRepository = yield* run(codingReview("conversation-1", {}), {
        db,
        vercel: vercel.layer,
      });
      const uncommitted = yield* run(
        codingReview("conversation-1", { repositoryId: "repo-2", scope: "uncommitted" }),
        { db, vercel: vercel.layer },
      );
      const expired = yield* run(codingReview("conversation-1", { repositoryId: "repo-2" }), {
        db: database({ state: "Expired", snapshots: { "row-repo-2": SNAPSHOT } }),
        vercel: vercel.layer,
      });
      const file = yield* run(
        codingReviewFile("conversation-1", {
          scope: "branch",
          repositoryId: "repo-2",
          path: "a.ts",
        }),
        { db, vercel: vercel.layer },
      );

      expect(stored).toStrictEqual({
        _tag: "Ready",
        repositories: [
          { repositoryId: "repo-1", fullName: "acme/api", defaultBranch: "main" },
          { repositoryId: "repo-2", fullName: "acme/web", defaultBranch: "main" },
        ],
        repositoryId: "repo-2",
        scope: "branch",
        commit: null,
        head: "feature",
        base: "origin/main",
        commits: SNAPSHOT.commits,
        files: [SUMMARY],
        truncated: false,
        revision: SNAPSHOT.revision,
        storedAt: SNAPSHOT.capturedAt.getTime(),
      });
      expect(knownStored).toStrictEqual(stored);
      expect(waking).toStrictEqual(stored);
      expect(otherRepository).toStrictEqual({ _tag: "Unavailable", reason: "sandboxNotRunning" });
      expect(uncommitted).toStrictEqual({ _tag: "Unavailable", reason: "sandboxNotRunning" });
      expect(expired).toStrictEqual({ _tag: "Unavailable", reason: "sandboxNotRunning" });
      expect(file).toStrictEqual({ _tag: "Unavailable", reason: "sandboxNotRunning" });
      expect(vercel.runs).toStrictEqual([]);
    }),
  );

  it.effect("refuses conversations the member can't write to", () =>
    Effect.gen(function* () {
      const exit = yield* run(codingReview("conversation-1", {}), {
        db: database({ conversation: false }),
        vercel: sandbox().layer,
      }).pipe(Effect.exit);

      expect(exit).toStrictEqual(Exit.fail(new NotFoundError({ message: "Chat not found" })));
    }),
  );

  it.effect("reviews the chosen repository's branch inside its checkout", () =>
    Effect.gen(function* () {
      const vercel = sandbox();

      const review = yield* run(codingReview("conversation-1", { repositoryId: "repo-2" }), {
        db: database({ state: "Running" }),
        vercel: vercel.layer,
      });

      expect(review).toStrictEqual({
        _tag: "Ready",
        repositories: [
          { repositoryId: "repo-1", fullName: "acme/api", defaultBranch: "main" },
          { repositoryId: "repo-2", fullName: "acme/web", defaultBranch: "main" },
        ],
        repositoryId: "repo-2",
        scope: "branch",
        commit: null,
        head: "feature",
        base: "origin/main",
        commits: [],
        files: [SUMMARY],
        truncated: false,
        revision: DIFF.revision,
      });
      expect(vercel.runs).toHaveLength(1);
      expect(vercel.runs[0]).toMatchObject({
        command: "node",
        cwd: "/reintersect/sandbox/repositories/acme-web",
      });
      expect(vercel.runs[0]?.args.slice(0, 2)).toStrictEqual([REVIEW_PROGRAM_PATH, "diff"]);
      expect(programInput(vercel.runs[0] ?? { command: "", args: [] })).toMatchObject({
        scope: "branch",
        defaultBranch: "main",
        baseSha: "repo-2-base",
      });
    }),
  );

  it.effect("skips the patch when the reader already holds this revision", () =>
    Effect.gen(function* () {
      const vercel = sandbox({ outputs: [{ _tag: "Unchanged", revision: DIFF.revision }] });

      const review = yield* run(codingReview("conversation-1", { known: DIFF.revision }), {
        db: database({ state: "Running" }),
        vercel: vercel.layer,
      });

      expect(review).toStrictEqual({ _tag: "Unchanged", revision: DIFF.revision });
      expect(programInput(vercel.runs[0] ?? { command: "", args: [] })).toMatchObject({
        known: DIFF.revision,
      });
    }),
  );

  it.effect("fails instead of guessing when the program answers with something else", () =>
    Effect.gen(function* () {
      const exit = yield* run(codingReview("conversation-1", {}), {
        db: database({ state: "Running" }),
        vercel: sandbox({ outputs: ["not json"] }).layer,
      }).pipe(Effect.exit);

      expect(Exit.isFailure(exit)).toBe(true);
    }),
  );

  it.effect("treats a sandbox the provider no longer has as asleep", () =>
    Effect.gen(function* () {
      const review = yield* run(codingReview("conversation-1", {}), {
        db: database({ state: "Running" }),
        vercel: sandbox({ missing: true }).layer,
      });

      expect(review).toStrictEqual({ _tag: "Unavailable", reason: "sandboxNotRunning" });
    }),
  );

  it.effect("reads the patches of the files asked for inside the checkout", () =>
    Effect.gen(function* () {
      const answer = {
        _tag: "Patches",
        files: [{ path: "a.ts", hash: SUMMARY.hash, patch: PATCH, state: "ready" }],
      };
      const vercel = sandbox({ outputs: [answer] });

      const patches = yield* run(
        codingReviewPatches("conversation-1", {
          scope: "uncommitted",
          repositoryId: "repo-2",
          files: [{ path: "a.ts", previousPath: "old.ts" }],
        }),
        { db: database({ state: "Running" }), vercel: vercel.layer },
      );
      const noCommit = yield* run(
        codingReviewPatches("conversation-1", {
          scope: "commit",
          repositoryId: "repo-2",
          files: [{ path: "a.ts" }],
        }),
        { db: database({ state: "Running" }), vercel: vercel.layer },
      );

      expect(patches).toStrictEqual(answer);
      expect(noCommit).toStrictEqual({ _tag: "Unavailable", reason: "commitNotFound" });
      expect(vercel.runs).toHaveLength(1);
      expect(vercel.runs[0]?.cwd).toBe("/reintersect/sandbox/repositories/acme-web");
      expect(vercel.runs[0]?.args.slice(0, 2)).toStrictEqual([REVIEW_PROGRAM_PATH, "patches"]);
      expect(programInput(vercel.runs[0] ?? { command: "", args: [] })).toMatchObject({
        scope: "uncommitted",
        baseSha: "repo-2-base",
        files: [{ path: "a.ts", previousPath: "old.ts" }],
      });
    }),
  );

  it.effect("serves stored patches while asleep and says why the rest are missing", () =>
    Effect.gen(function* () {
      const vercel = sandbox();
      const db = database({ state: "Stopped", storedFiles: { "row-repo-1": STORED_FILES } });
      const files = ["a.ts", "huge.ts", "skipped.ts", "gone.ts"].map((path) => ({ path }));

      const stored = yield* run(
        codingReviewPatches("conversation-1", { scope: "branch", repositoryId: "repo-1", files }),
        { db, vercel: vercel.layer },
      );
      const staged = yield* run(
        codingReviewPatches("conversation-1", { scope: "staged", repositoryId: "repo-1", files }),
        { db, vercel: vercel.layer },
      );
      const expired = yield* run(
        codingReviewPatches("conversation-1", { scope: "branch", repositoryId: "repo-1", files }),
        {
          db: database({ state: "Expired", storedFiles: { "row-repo-1": STORED_FILES } }),
          vercel: vercel.layer,
        },
      );

      expect(stored).toStrictEqual({
        _tag: "Patches",
        files: [
          { path: "a.ts", hash: SUMMARY.hash, patch: PATCH, state: "ready" },
          { path: "huge.ts", hash: "e".repeat(40), patch: null, state: "tooLarge" },
          { path: "skipped.ts", hash: "f".repeat(40), patch: null, state: "notStored" },
          { path: "gone.ts", hash: null, patch: null, state: "missing" },
        ],
      });
      expect(staged).toStrictEqual({ _tag: "Unavailable", reason: "sandboxNotRunning" });
      expect(expired).toStrictEqual({ _tag: "Unavailable", reason: "sandboxNotRunning" });
      expect(vercel.runs).toStrictEqual([]);
    }),
  );

  it.effect("reads both sides of a file for expanding context", () =>
    Effect.gen(function* () {
      const vercel = sandbox({
        outputs: [{ _tag: "Contents", oldContents: "a\n", newContents: "b\n" }],
      });

      const contents = yield* run(
        codingReviewFile("conversation-1", {
          scope: "uncommitted",
          repositoryId: "repo-1",
          path: "a.ts",
        }),
        { db: database({ state: "Running" }), vercel: vercel.layer },
      );

      expect(contents).toStrictEqual({ _tag: "Contents", oldContents: "a\n", newContents: "b\n" });
      expect(vercel.runs[0]?.cwd).toBe("/reintersect/sandbox/repositories/acme-api");
      expect(vercel.runs[0]?.args[1]).toBe("file");
    }),
  );
});

describe("coding review events", () => {
  it.effect("relays what the watcher reports and stops at its end", () =>
    Effect.gen(function* () {
      const vercel = sandbox({
        logs: [
          stdout({ _tag: "Ready", directories: 12, partial: false }),
          { stream: "stderr", data: "noise\n" },
          { stream: "stdout", data: '{"_tag":"Changed","paths":["src/a.ts"],' },
          { stream: "stdout", data: '"total":1,"git":false}\nnot json\n' },
          stdout({ _tag: "Alive" }, { _tag: "Changed", paths: [], total: 0, git: true }),
          stdout(
            { _tag: "Expired" },
            { _tag: "Changed", paths: ["late.ts"], total: 1, git: false },
          ),
        ],
      });

      const response = yield* run(codingReviewEvents("conversation-1", {}), {
        db: database({ state: "Running" }),
        vercel: vercel.layer,
      });

      expect(yield* sentEvents(response)).toStrictEqual([
        { _tag: "Watching", partial: false },
        { _tag: "Changed", paths: ["src/a.ts"], total: 1, git: false },
        { _tag: "Changed", paths: [], total: 0, git: true },
      ]);
      expect(vercel.runs[0]).toMatchObject({
        command: "node",
        cwd: "/reintersect/sandbox/repositories/acme-api",
        ownership: "foreground",
      });
      expect(vercel.runs[0]?.args.slice(0, 2)).toStrictEqual([REVIEW_PROGRAM_PATH, "watch"]);
      expect(vercel.stopped).toStrictEqual(["watch"]);
    }),
  );

  it.effect("tells the reader why it cannot watch, once", () =>
    Effect.gen(function* () {
      const asleep = yield* run(codingReviewEvents("conversation-1", {}), {
        db: database({ state: "Stopped" }),
        vercel: sandbox().layer,
      });
      const gone = yield* run(codingReviewEvents("conversation-1", {}), {
        db: database({ state: "Running" }),
        vercel: sandbox({ missing: true }).layer,
      });
      const busy = yield* run(codingReviewEvents("conversation-1", {}), {
        db: database({ state: "Running" }),
        vercel: sandbox({
          logs: [stdout({ _tag: "Busy" }, { _tag: "Changed", paths: [], total: 0, git: true })],
        }).layer,
      });
      const empty = yield* run(codingReviewEvents("conversation-1", {}), {
        db: database({}),
        vercel: sandbox().layer,
      });

      expect(yield* sentEvents(asleep)).toStrictEqual([
        { _tag: "Unavailable", reason: "sandboxNotRunning" },
      ]);
      expect(yield* sentEvents(gone)).toStrictEqual([
        { _tag: "Unavailable", reason: "sandboxNotRunning" },
      ]);
      expect(yield* sentEvents(busy)).toStrictEqual([{ _tag: "Unavailable", reason: "busy" }]);
      expect(yield* sentEvents(empty)).toStrictEqual([
        { _tag: "Unavailable", reason: "noRepository" },
      ]);
    }),
  );
});
