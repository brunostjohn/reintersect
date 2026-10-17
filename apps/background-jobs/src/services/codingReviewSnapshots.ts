import type { CodingReviewFileSummary } from "@reintersect/effect/codingReview";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import {
  CODING_REVIEW_COMMIT_LIMIT,
  codingReviewPatchBatches,
} from "@reintersect/effect/codingReview";
import {
  ReviewProgramDiff,
  ReviewProgramPatches,
  runReviewProgram,
} from "@reintersect/effect/codingReviewProgram";
import { VercelSandbox } from "@reintersect/effect/services";
import { Array, Clock, Effect, Match, Option, Schema } from "effect";
import { snapshotDelta } from "./codingReviewSnapshotDelta";

interface SnapshotRepository {
  readonly id: string;
  readonly localPath: string;
  readonly defaultBranch: string;
  readonly baseSha: string | null;
  readonly reviewSnapshot: { readonly id: string; readonly revision: string } | null;
}

type StorableDiff = Extract<typeof StorableReviewDiff.Type, { readonly _tag: "Diff" }>;

interface StoreDiffOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repository: SnapshotRepository;
  readonly diff: StorableDiff;
  readonly capturedAt: Date;
}

interface ReadPatchesOptions {
  readonly sandbox: VercelSandboxInstance;
  readonly repository: SnapshotRepository;
  readonly files: ReadonlyArray<CodingReviewFileSummary>;
}

const NUL = "\u0000";
const REPLACEMENT_CHARACTER = "�";
const SNAPSHOT_REFERENCE_MAX_LENGTH = 1024;
const SNAPSHOT_PATH_MAX_LENGTH = 800;
const SNAPSHOT_DELETE_CHUNK = 1000;
const SNAPSHOT_TRANSACTION_TIMEOUT_MS = 30_000;

const storablePath = (path: string | null) =>
  path === null || (path.length <= SNAPSHOT_PATH_MAX_LENGTH && !path.includes(NUL));

const StorableReviewDiff = ReviewProgramDiff.pipe(
  Schema.filter(
    (answer) =>
      answer._tag !== "Diff" ||
      (answer.commits.length <= CODING_REVIEW_COMMIT_LIMIT &&
        answer.head.length <= SNAPSHOT_REFERENCE_MAX_LENGTH &&
        answer.base.length <= SNAPSHOT_REFERENCE_MAX_LENGTH &&
        answer.revision.length <= SNAPSHOT_REFERENCE_MAX_LENGTH) ||
      "the review program answered with more than a snapshot can hold",
  ),
);

const storableFiles = (files: ReadonlyArray<CodingReviewFileSummary>) => [
  ...new Map(
    files
      .filter((file) => storablePath(file.path) && storablePath(file.previousPath))
      .map((file) => [file.path, file]),
  ).values(),
];

const patchTarget = ({ path, previousPath }: CodingReviewFileSummary) =>
  previousPath === null ? { path } : { path, previousPath };

export class CodingReviewSnapshots extends Effect.Service<CodingReviewSnapshots>()(
  "@reintersect/background-jobs/CodingReviewSnapshots",
  {
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const vercel = yield* VercelSandbox;

      const snapshots = db.memberAgentConversationCodingReviewSnapshot;
      const snapshotFiles = db.memberAgentConversationCodingReviewSnapshotFile;

      const readPatches = Effect.fn("codingReviewSnapshots.readPatches")(function* ({
        sandbox,
        repository,
        files,
      }: ReadPatchesOptions) {
        const expected = new Map(files.map(({ path, hash }) => [path, hash]));
        const batches = yield* Effect.forEach(codingReviewPatchBatches(files), (batch) =>
          runReviewProgram(sandbox, {
            cwd: repository.localPath,
            command: "patches",
            input: {
              scope: "branch",
              defaultBranch: repository.defaultBranch,
              baseSha: repository.baseSha,
              files: batch.map(patchTarget),
            },
          }).pipe(Effect.flatMap(Schema.decodeUnknown(Schema.parseJson(ReviewProgramPatches)))),
        );

        return new Map(
          batches
            .flatMap((answer) => (answer._tag === "Patches" ? answer.files : []))
            .filter(({ path, hash, state }) => state === "ready" && expected.get(path) === hash)
            .flatMap(({ path, patch }) =>
              patch === null ? [] : [[path, patch.replaceAll(NUL, REPLACEMENT_CHARACTER)] as const],
            ),
        );
      });

      const storeDiff = Effect.fn("codingReviewSnapshots.storeDiff")(function* ({
        sandbox,
        repository,
        diff,
        capturedAt,
      }: StoreDiffOptions) {
        const snapshotId = repository.reviewSnapshot?.id;
        const [rows, unstored] =
          snapshotId === undefined
            ? [[], []]
            : yield* Effect.all([
                snapshotFiles.findMany({
                  where: { snapshotId },
                  select: { path: true, hash: true, bytes: true },
                }),
                snapshotFiles.findMany({
                  where: { snapshotId, patch: null },
                  select: { path: true },
                }),
              ]);
        const unstoredPaths = new Set(unstored.map(({ path }) => path));
        const files = storableFiles(diff.files);
        const delta = snapshotDelta({
          files,
          stored: rows.map((row) => ({ ...row, stored: !unstoredPaths.has(row.path) })),
        });
        const patches = yield* readPatches({ sandbox, repository, files: delta.fetch });
        const written = [
          ...delta.changed,
          ...delta.missingPatch.filter(({ path }) => patches.has(path)),
        ];
        const replaced = [...delta.removed, ...written.map(({ path }) => path)];
        const header = {
          head: diff.head,
          base: diff.base,
          commits: [...diff.commits],
          truncated: diff.truncated || files.length < diff.files.length,
          revision: diff.revision,
          capturedAt,
        };

        yield* db.$transaction(
          Effect.gen(function* () {
            const snapshot = yield* snapshots.upsert({
              where: { repositoryId: repository.id },
              create: { repositoryId: repository.id, ...header },
              update: header,
              select: { id: true },
            });

            yield* Effect.forEach(
              Array.chunksOf(replaced, SNAPSHOT_DELETE_CHUNK),
              (paths) =>
                snapshotFiles.deleteMany({
                  where: { snapshotId: snapshot.id, path: { in: paths } },
                }),
              { discard: true },
            );
            yield* snapshotFiles
              .createMany({
                data: written.map((file) => ({
                  snapshotId: snapshot.id,
                  path: file.path,
                  previousPath: file.previousPath,
                  status: file.status,
                  binary: file.binary,
                  additions: file.additions,
                  deletions: file.deletions,
                  lines: file.lines,
                  bytes: file.bytes,
                  hash: file.hash,
                  patch: patches.get(file.path) ?? null,
                })),
              })
              .pipe(Effect.when(() => written.length > 0));
          }),
          { timeout: SNAPSHOT_TRANSACTION_TIMEOUT_MS },
        );
      });

      const captureRepository = Effect.fn("codingReviewSnapshots.captureRepository")(function* (
        sandbox: VercelSandboxInstance,
        repository: SnapshotRepository,
      ) {
        const stdout = yield* runReviewProgram(sandbox, {
          cwd: repository.localPath,
          command: "diff",
          input: {
            scope: "branch",
            defaultBranch: repository.defaultBranch,
            baseSha: repository.baseSha,
            known: repository.reviewSnapshot?.revision,
          },
        });
        const answer = yield* Schema.decodeUnknown(Schema.parseJson(StorableReviewDiff))(stdout);
        const capturedAt = new Date(yield* Clock.currentTimeMillis);

        yield* Match.value(answer).pipe(
          Match.tag("Diff", (diff) => storeDiff({ sandbox, repository, diff, capturedAt })),
          Match.tag("Unchanged", () =>
            snapshots.updateMany({ where: { repositoryId: repository.id }, data: { capturedAt } }),
          ),
          Match.tag("NoRepository", "CommitNotFound", () =>
            snapshots.deleteMany({ where: { repositoryId: repository.id } }),
          ),
          Match.exhaustive,
        );
      });

      return {
        capture: Effect.fn("codingReviewSnapshots.capture")(function* (conversationId: string) {
          const sandbox = yield* db.memberAgentConversationCodingSandbox
            .findFirst({
              where: { conversationId, state: { in: ["Running", "Stopping"] } },
              select: {
                vercelSandboxName: true,
                repositories: {
                  select: {
                    id: true,
                    localPath: true,
                    defaultBranch: true,
                    baseSha: true,
                    reviewSnapshot: { select: { id: true, revision: true } },
                  },
                },
              },
            })
            .pipe(Effect.map(Option.fromNullable));

          if (Option.isNone(sandbox) || sandbox.value.repositories.length === 0) return;

          const { vercelSandboxName, repositories } = sandbox.value;

          yield* vercel.getSandboxWithoutResume(vercelSandboxName).pipe(
            Effect.flatMap((instance) =>
              Effect.forEach(
                repositories,
                (repository) => captureRepository(instance, repository),
                { concurrency: 2, discard: true },
              ),
            ),
            Effect.catchTags({
              VercelSandboxNotFoundError: () => Effect.void,
              VercelSandboxConflictError: () => Effect.void,
            }),
            Effect.scoped,
          );
        }),
      };
    }),
  },
) {}
