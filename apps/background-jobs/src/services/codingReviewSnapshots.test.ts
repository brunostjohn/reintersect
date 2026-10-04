import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CODING_REVIEW_FILE_PATCH_MAX_BYTES } from "@reintersect/effect/codingReview";
import { VercelSandbox, VercelSandboxNotFoundError } from "@reintersect/effect/services";
import { Effect, Exit, Layer } from "effect";
import { CodingReviewSnapshots } from "#services/codingReviewSnapshots";

interface ProgramCall {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly cwd: string;
}

interface StoredRow {
  readonly path: string;
  readonly hash: string;
  readonly bytes: number;
  readonly stored: boolean;
}

interface SandboxPatch {
  readonly hash: string;
  readonly patch: string;
}

interface FixtureOptions {
  readonly repositories?: ReadonlyArray<typeof REPOSITORY | typeof FRESH_REPOSITORY>;
  readonly running?: boolean;
  readonly answer?: object;
  readonly stored?: ReadonlyArray<StoredRow>;
  readonly patches?: Readonly<Record<string, SandboxPatch>>;
  readonly sandboxGone?: boolean;
}

interface FileRowsQuery {
  readonly where: { readonly patch?: null };
}

interface PatchesInput {
  readonly files: ReadonlyArray<{ readonly path: string }>;
}

const REPOSITORY = {
  id: "repository-1",
  localPath: "/vercel/sandbox/repositories/acme-demo",
  defaultBranch: "main",
  baseSha: "4f2cc6498b274a37803255f99ba0b3ad0f06febb",
  reviewSnapshot: { id: "snapshot-1", revision: "a".repeat(40) },
};

const FRESH_REPOSITORY = { ...REPOSITORY, reviewSnapshot: null };

const summary = (path: string, hash: string, bytes = 40) => ({
  path,
  previousPath: null,
  status: "modified",
  binary: false,
  additions: 1,
  deletions: 0,
  lines: 1,
  bytes,
  hash,
});

const DIFF = {
  _tag: "Diff",
  revision: "b".repeat(40),
  head: "reintersect/live-review",
  base: "origin/main",
  commits: [{ sha: "c".repeat(40), shortSha: "ccccccc", subject: "feat: warmer greeting" }],
  files: [summary("src/a.ts", "1".repeat(40))],
  truncated: false,
};

const PATCHES: Readonly<Record<string, SandboxPatch>> = {
  "src/a.ts": { hash: "1".repeat(40), patch: "diff --git a/src/a.ts b/src/a.ts\n+'\u0000'\n" },
};

const fixture = ({
  repositories = [FRESH_REPOSITORY],
  running = true,
  answer = DIFF,
  stored = [],
  patches = PATCHES,
  sandboxGone = false,
}: FixtureOptions = {}) => {
  const lookups: Array<string> = [];
  const calls: Array<ProgramCall> = [];
  const writes: Array<[string, Record<string, unknown>]> = [];

  const record = (operation: string) => (request: Record<string, unknown>) =>
    Effect.sync(() => {
      writes.push([operation, request]);

      return { count: 1, id: "snapshot-1" };
    });

  const programOutput = ({ args }: ProgramCall) => {
    if (args[1] !== "patches") return answer;

    const { files } = JSON.parse(args.at(-1) ?? "{}") as PatchesInput;

    return {
      _tag: "Patches",
      files: files.map(({ path }) => {
        const found = patches[path];

        return found === undefined
          ? { path, hash: null, patch: null, state: "missing" }
          : { path, hash: found.hash, patch: found.patch, state: "ready" };
      }),
    };
  };

  const layer = CodingReviewSnapshots.Default.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(PrismaService, {
          $transaction: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
          memberAgentConversationCodingSandbox: {
            findFirst: () =>
              Effect.succeed(running ? { vercelSandboxName: "provider-name", repositories } : null),
          },
          memberAgentConversationCodingReviewSnapshot: {
            upsert: record("upsert"),
            updateMany: record("updateMany"),
            deleteMany: record("deleteMany"),
          },
          memberAgentConversationCodingReviewSnapshotFile: {
            findMany: ({ where }: FileRowsQuery) =>
              Effect.succeed(
                stored
                  .filter(({ stored: kept }) => !("patch" in where && kept))
                  .map(({ path, hash, bytes }) => ({ path, hash, bytes })),
              ),
            deleteMany: record("deleteFiles"),
            createMany: record("createFiles"),
          },
        } as unknown as PrismaService),
        Layer.succeed(VercelSandbox, {
          getSandboxWithoutResume: (name: string) =>
            Effect.sync(() => lookups.push(name)).pipe(
              Effect.zipRight(
                sandboxGone
                  ? Effect.fail(
                      new VercelSandboxNotFoundError({
                        message: "gone",
                        operation: "get",
                        resourceId: name,
                      }),
                    )
                  : Effect.void,
              ),
              Effect.as({
                runCommand: (call: ProgramCall) =>
                  Effect.sync(() => calls.push(call)).pipe(
                    Effect.as({
                      exitCode: 0,
                      stdout: JSON.stringify(programOutput(call)),
                      stderr: "",
                    }),
                  ),
              }),
            ),
        } as unknown as VercelSandbox),
      ),
    ),
  );

  return { lookups, calls, writes, layer };
};

const capture = (test: ReturnType<typeof fixture>) =>
  Effect.flatMap(CodingReviewSnapshots, (snapshots) => snapshots.capture("conversation-1")).pipe(
    Effect.provide(test.layer),
  );

const inputOf = (call: ProgramCall | undefined) => JSON.parse(call?.args.at(-1) ?? "{}");

const writesOf = (test: ReturnType<typeof fixture>, operation: string) =>
  test.writes.filter(([name]) => name === operation).map(([, request]) => request);

describe("CodingReviewSnapshots", () => {
  it.effect("stores the first capture as one row per file, patches included", () =>
    Effect.gen(function* () {
      const test = fixture();

      yield* capture(test);

      const [diffCall, patchesCall] = test.calls;

      expect(diffCall).toMatchObject({ command: "node", cwd: REPOSITORY.localPath });
      expect(diffCall?.args[1]).toBe("diff");
      expect(inputOf(diffCall)).toMatchObject({
        scope: "branch",
        defaultBranch: "main",
        baseSha: REPOSITORY.baseSha,
      });
      expect(inputOf(diffCall)).not.toHaveProperty("known");
      expect(patchesCall?.args[1]).toBe("patches");
      expect(inputOf(patchesCall).files).toStrictEqual([{ path: "src/a.ts" }]);
      expect(test.writes).toStrictEqual([
        [
          "upsert",
          {
            where: { repositoryId: "repository-1" },
            create: expect.objectContaining({ repositoryId: "repository-1" }),
            update: {
              head: DIFF.head,
              base: DIFF.base,
              commits: DIFF.commits,
              truncated: false,
              revision: DIFF.revision,
              capturedAt: expect.any(Date),
            },
            select: { id: true },
          },
        ],
        ["deleteFiles", { where: { snapshotId: "snapshot-1", path: { in: ["src/a.ts"] } } }],
        [
          "createFiles",
          {
            data: [
              {
                ...summary("src/a.ts", "1".repeat(40)),
                snapshotId: "snapshot-1",
                patch: "diff --git a/src/a.ts b/src/a.ts\n+'�'\n",
              },
            ],
          },
        ],
      ]);
    }),
  );

  it.effect("writes only the files whose diff changed since the last capture", () =>
    Effect.gen(function* () {
      const test = fixture({
        repositories: [REPOSITORY],
        answer: {
          ...DIFF,
          files: [
            summary("kept.ts", "1".repeat(40)),
            summary("edited.ts", "3".repeat(40)),
            summary("unsaved.ts", "4".repeat(40)),
            summary("new.ts", "5".repeat(40)),
          ],
        },
        stored: [
          { path: "kept.ts", hash: "1".repeat(40), bytes: 40, stored: true },
          { path: "edited.ts", hash: "2".repeat(40), bytes: 40, stored: true },
          { path: "unsaved.ts", hash: "4".repeat(40), bytes: 40, stored: false },
          { path: "reverted.ts", hash: "6".repeat(40), bytes: 40, stored: true },
        ],
        patches: {
          "edited.ts": { hash: "3".repeat(40), patch: "edited" },
          "unsaved.ts": { hash: "4".repeat(40), patch: "unsaved" },
          "new.ts": { hash: "5".repeat(40), patch: "new" },
        },
      });

      yield* capture(test);

      expect(inputOf(test.calls[0]).known).toBe(REPOSITORY.reviewSnapshot.revision);
      expect(inputOf(test.calls[1]).files).toStrictEqual([
        { path: "edited.ts" },
        { path: "new.ts" },
        { path: "unsaved.ts" },
      ]);
      expect(writesOf(test, "deleteFiles")).toStrictEqual([
        {
          where: {
            snapshotId: "snapshot-1",
            path: { in: ["reverted.ts", "edited.ts", "new.ts", "unsaved.ts"] },
          },
        },
      ]);
      expect(
        writesOf(test, "createFiles").flatMap(({ data }) =>
          (data as ReadonlyArray<{ path: string; patch: string | null }>).map(({ path, patch }) => [
            path,
            patch,
          ]),
        ),
      ).toStrictEqual([
        ["edited.ts", "edited"],
        ["new.ts", "new"],
        ["unsaved.ts", "unsaved"],
      ]);
    }),
  );

  it.effect("keeps the listing but not the patch when it is too big or changed mid-capture", () =>
    Effect.gen(function* () {
      const test = fixture({
        answer: {
          ...DIFF,
          files: [
            summary("huge.ts", "1".repeat(40), CODING_REVIEW_FILE_PATCH_MAX_BYTES + 1),
            summary("racing.ts", "2".repeat(40)),
          ],
        },
        patches: { "racing.ts": { hash: "3".repeat(40), patch: "newer" } },
      });

      yield* capture(test);

      expect(inputOf(test.calls[1]).files).toStrictEqual([{ path: "racing.ts" }]);
      expect(
        writesOf(test, "createFiles").flatMap(({ data }) =>
          (data as ReadonlyArray<{ path: string; hash: string; patch: string | null }>).map(
            ({ path, hash, patch }) => [path, hash, patch],
          ),
        ),
      ).toStrictEqual([
        ["huge.ts", "1".repeat(40), null],
        ["racing.ts", "2".repeat(40), null],
      ]);
    }),
  );

  it.effect("only moves the capture time forward when nothing changed", () =>
    Effect.gen(function* () {
      const test = fixture({
        repositories: [REPOSITORY],
        answer: { _tag: "Unchanged", revision: REPOSITORY.reviewSnapshot.revision },
      });

      yield* capture(test);

      expect(test.calls).toHaveLength(1);
      expect(test.writes).toStrictEqual([
        [
          "updateMany",
          { where: { repositoryId: "repository-1" }, data: { capturedAt: expect.any(Date) } },
        ],
      ]);
    }),
  );

  it.effect("drops the snapshot of a checkout that is no longer a repository", () =>
    Effect.gen(function* () {
      const test = fixture({ answer: { _tag: "NoRepository" } });

      yield* capture(test);

      expect(test.writes).toStrictEqual([
        ["deleteMany", { where: { repositoryId: "repository-1" } }],
      ]);
    }),
  );

  it.effect("captures every repository in the sandbox", () =>
    Effect.gen(function* () {
      const second = {
        ...FRESH_REPOSITORY,
        id: "repository-2",
        localPath: "/vercel/sandbox/repositories/acme-web",
      };
      const test = fixture({ repositories: [FRESH_REPOSITORY, second] });

      yield* capture(test);

      expect([...new Set(test.calls.map(({ cwd }) => cwd))].sort()).toStrictEqual(
        [REPOSITORY.localPath, second.localPath].sort(),
      );
      expect(writesOf(test, "upsert").map(({ where }) => where)).toStrictEqual(
        expect.arrayContaining([
          { repositoryId: "repository-1" },
          { repositoryId: "repository-2" },
        ]),
      );
    }),
  );

  it.effect("skips files a snapshot can't hold and says the listing is incomplete", () =>
    Effect.gen(function* () {
      const test = fixture({
        answer: {
          ...DIFF,
          files: [
            summary("src/a.ts", "1".repeat(40)),
            summary(`${"deep/".repeat(200)}a.ts`, "2".repeat(40)),
            summary("src/a.ts", "1".repeat(40)),
          ],
        },
      });

      yield* capture(test);

      expect(writesOf(test, "upsert")[0]).toMatchObject({ update: { truncated: true } });
      expect(
        writesOf(test, "createFiles").flatMap(({ data }) =>
          (data as ReadonlyArray<{ path: string }>).map(({ path }) => path),
        ),
      ).toStrictEqual(["src/a.ts"]);
    }),
  );

  it.effect(
    "refuses an answer with more than a snapshot may hold, whatever the sandbox sends",
    () =>
      Effect.gen(function* () {
        const test = fixture({ answer: { ...DIFF, head: "h".repeat(2000) } });

        const exit = yield* capture(test).pipe(Effect.exit);

        expect(Exit.isFailure(exit)).toBe(true);
        expect(test.writes).toStrictEqual([]);
      }),
  );

  it.effect("never touches a sandbox that is not running, or one the provider no longer has", () =>
    Effect.gen(function* () {
      const asleep = fixture({ running: false });
      const gone = fixture({ sandboxGone: true });

      yield* capture(asleep);
      yield* capture(gone);

      expect(asleep.lookups).toStrictEqual([]);
      expect(gone.lookups).toStrictEqual(["provider-name"]);
      expect([...asleep.writes, ...gone.writes, ...gone.calls]).toStrictEqual([]);
    }),
  );
});
