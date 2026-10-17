import type { HarnessKind } from "@reintersect/effect/ai/harness";
import type { VercelSandboxInstance } from "@reintersect/effect/services";
import type {
  BackupHarnessSessionOptions,
  RestoreHarnessSessionOptions,
} from "./harnessSessionTypes";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { HarnessSessionRestoreError } from "@reintersect/effect/errors";
import { S3Service, VercelSandbox } from "@reintersect/effect/services";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Array, Clock, Duration, Effect, Option, Schedule, Schema } from "effect";
import { HARNESS_PROVIDERS } from "#ai/harness/harnessCredentials";
import { HARNESS_PATHS, HARNESS_ROOT } from "#ai/harness/harnessPaths";
import { shellQuote } from "./codingWorkspaceHelpers";
import { HarnessSessions } from "./harnessSessions";
import { HARNESS_BACKUP_MAX_BYTES, HarnessSessionBackupError } from "./harnessSessionTypes";

const NOTHING_TO_ARCHIVE_EXIT = 3;
const ARCHIVE_COMMAND_TIMEOUT = Duration.minutes(10);
const BUSY_RECHECK_INTERVAL = Duration.seconds(30);
const BUSY_RECHECKS = 4;
const HISTORY_GONE =
  "The agent's earlier history was lost with its sandbox and no backup exists to restore it.";
const DOWNLOAD_FAILED = "The agent's session backup could not be downloaded.";
const EXTRACT_FAILED = "The agent's session backup could not be restored into the sandbox.";
const NOTHING_RESTORED = "The agent's session backup held no session files.";
const MARKER_FAILED = "The sandbox could not record which agent session it holds.";

const EarlierTurns = Schema.Union(
  Schema.Struct({ claudeSessionId: Schema.String }),
  Schema.Struct({ threadId: Schema.String }),
);
const hasEarlierTurns = Schema.is(
  Schema.Union(EarlierTurns, Schema.Struct({ data: EarlierTurns })),
);

const quotedBackupPaths = (kind: HarnessKind) =>
  Array.map(HARNESS_PATHS[kind].backupPaths, shellQuote).join(" ");

const archiveCommand = (kind: HarnessKind, archivePath: string) =>
  `cd ${shellQuote(HARNESS_ROOT)} && set -- && for path in ${quotedBackupPaths(kind)}; do [ -e "$path" ] && set -- "$@" "$path"; done; [ "$#" -gt 0 ] || exit ${NOTHING_TO_ARCHIVE_EXIT}; tar -czf ${shellQuote(archivePath)} "$@" && stat -c %s ${shellQuote(archivePath)}`;

const extractCommand = (archivePath: string) =>
  `mkdir -p ${shellQuote(HARNESS_ROOT)} && tar -xzf ${shellQuote(archivePath)} -C ${shellQuote(HARNESS_ROOT)}`;

const landedCommand = (kind: HarnessKind) =>
  `cd ${shellQuote(HARNESS_ROOT)} && for path in ${quotedBackupPaths(kind)}; do [ -e "$path" ] && find "$path" -type f -print -quit; done | grep -q .`;

const markerCommand = (kind: HarnessKind, harnessSessionId: string) =>
  `mkdir -p ${shellQuote(HARNESS_PATHS[kind].configDirectory)} && printf '%s' ${shellQuote(harnessSessionId)} > ${shellQuote(HARNESS_PATHS[kind].markerPath)}`;

const readMarker = (sandbox: VercelSandboxInstance, kind: HarnessKind) =>
  sandbox.readFile({ path: HARNESS_PATHS[kind].markerPath }).pipe(
    Effect.map((content) => Option.some(content.trim())),
    Effect.catchTag("VercelSandboxFileNotFoundError", () => Effect.succeedNone),
  );

const removeArchive = (sandbox: VercelSandboxInstance, archivePath: string) =>
  sandbox
    .executeCommand({ command: `rm -f -- ${shellQuote(archivePath)}` })
    .pipe(logAndIgnoreFailure({ label: "Failed to remove a harness session archive" }));

export class HarnessSessionBackup extends Effect.Service<HarnessSessionBackup>()(
  "@reintersect/background-jobs/HarnessSessionBackup",
  {
    dependencies: [HarnessSessions.Default],
    effect: Effect.gen(function* () {
      const db = yield* PrismaService;
      const s3 = yield* S3Service;
      const vercel = yield* VercelSandbox;
      const sessions = yield* HarnessSessions;

      const generationIdle = (conversationId: string) =>
        db.memberAgentConversation
          .findUnique({ where: { id: conversationId }, select: conversationTurnStateSelect })
          .pipe(
            Effect.map((conversation) =>
              Option.exists(Option.fromNullable(conversation), (row) => {
                const { ongoingStreamId, generationRequestedAt } = conversationTurnState(row);

                return ongoingStreamId === null && generationRequestedAt === null;
              }),
            ),
          );

      const runningSandboxName = (conversationId: string) =>
        db.memberAgentConversationCodingSandbox
          .findUnique({
            where: { conversationId },
            select: { state: true, vercelSandboxName: true },
          })
          .pipe(
            Effect.map((sandbox) =>
              Option.fromNullable(sandbox).pipe(
                Option.filter(({ state }) => state === "Running"),
                Option.map(({ vercelSandboxName }) => vercelSandboxName),
              ),
            ),
          );

      const extractBackup = Effect.fn("harnessSessionBackup.extractBackup")(function* (
        { sandbox, kind }: RestoreHarnessSessionOptions,
        backupKey: string,
      ) {
        const archivePath = `/tmp/reintersect-harness-restore-${createId()}.tar.gz`;
        const failure = (message: string) =>
          new HarnessSessionRestoreError({ provider: HARNESS_PROVIDERS[kind], message });

        const restore = Effect.gen(function* () {
          const archive = yield* s3
            .readAgentAttachment(backupKey)
            .pipe(Effect.mapError(() => failure(DOWNLOAD_FAILED)));

          yield* sandbox
            .writeFiles([{ path: archivePath, content: archive }])
            .pipe(Effect.mapError(() => failure(EXTRACT_FAILED)));
          const extracted = yield* sandbox
            .executeCommand({
              command: extractCommand(archivePath),
              timeoutMs: Duration.toMillis(ARCHIVE_COMMAND_TIMEOUT),
            })
            .pipe(Effect.mapError(() => failure(EXTRACT_FAILED)));

          if (extracted.exitCode !== 0) return yield* failure(EXTRACT_FAILED);

          const landed = yield* sandbox
            .executeCommand({ command: landedCommand(kind) })
            .pipe(Effect.mapError(() => failure(EXTRACT_FAILED)));

          if (landed.exitCode !== 0) return yield* failure(NOTHING_RESTORED);
        });

        yield* restore.pipe(Effect.ensuring(removeArchive(sandbox, archivePath)));
      });

      return {
        backup: Effect.fn("harnessSessionBackup.backup")(function* ({
          conversationId,
          organizationId,
          kind,
        }: BackupHarnessSessionOptions) {
          const idle = yield* Effect.repeat(
            generationIdle(conversationId),
            Schedule.spaced(BUSY_RECHECK_INTERVAL).pipe(
              Schedule.intersect(Schedule.recurs(BUSY_RECHECKS)),
              Schedule.whileInput((settled: boolean) => !settled),
              Schedule.passthrough,
            ),
          );

          if (!idle) return "busy" as const;

          const sandboxName = yield* runningSandboxName(conversationId);
          const session = yield* sessions.load(conversationId);

          if (Option.isNone(sandboxName) || Option.isNone(session)) return "unavailable" as const;

          const sandbox = yield* vercel.getSandboxWithoutResume(sandboxName.value);
          const marker = yield* readMarker(sandbox, kind);

          if (!Option.contains(marker, session.value.harnessSessionId)) return "foreign" as const;

          const previousKey = Option.fromNullable(session.value.backupKey);
          const revision = createId();
          const archivePath = `/tmp/reintersect-harness-backup-${revision}.tar.gz`;
          const backupKey = `harness-sessions/${organizationId}/${conversationId}/${revision}.tar.gz`;

          const store = Effect.gen(function* () {
            const archived = yield* sandbox.executeCommand({
              command: archiveCommand(kind, archivePath),
              timeoutMs: Duration.toMillis(ARCHIVE_COMMAND_TIMEOUT),
            });

            if (archived.exitCode === NOTHING_TO_ARCHIVE_EXIT) return "empty" as const;
            if (archived.exitCode !== 0)
              return yield* new HarnessSessionBackupError({
                message: "The harness session files could not be archived.",
              });

            const bytes = yield* Schema.decodeUnknown(Schema.NumberFromString)(
              archived.stdout.trim().split("\n").at(-1),
            ).pipe(
              Effect.mapError(
                () =>
                  new HarnessSessionBackupError({ message: "The archive size was unreadable." }),
              ),
            );

            if (bytes > HARNESS_BACKUP_MAX_BYTES) {
              yield* Effect.logWarning("Skipped an oversized harness session backup", {
                conversationId,
                bytes,
              });

              return "oversized" as const;
            }

            const archive = yield* sandbox.readBinaryFile({ path: archivePath });

            if (!(yield* generationIdle(conversationId))) return "discarded" as const;

            yield* s3.uploadAgentAttachment({
              key: backupKey,
              file: archive,
              contentLength: archive.byteLength,
              contentType: "application/gzip",
            });
            const backupAt = new Date(yield* Clock.currentTimeMillis);
            const recorded = yield* sessions.recordBackup({ conversationId, backupKey, backupAt });

            if (!recorded) {
              yield* s3.deleteAgentAttachment(backupKey);

              return "discarded" as const;
            }

            yield* Option.match(previousKey, {
              onNone: () => Effect.void,
              onSome: (key) =>
                s3.deleteAgentAttachment(key).pipe(
                  logAndIgnoreFailure({
                    label: "Failed to delete a superseded harness session backup",
                    context: { conversationId },
                  }),
                ),
            });

            return "saved" as const;
          });

          return yield* store.pipe(Effect.ensuring(removeArchive(sandbox, archivePath)));
        }, Effect.scoped),
        restoreIfNeeded: Effect.fn("harnessSessionBackup.restoreIfNeeded")(function* (
          options: RestoreHarnessSessionOptions,
        ) {
          const { conversationId, sandbox, kind, harnessSessionId } = options;

          const marker = yield* readMarker(sandbox, kind);

          if (Option.contains(marker, harnessSessionId)) return;

          const failure = (message: string) =>
            new HarnessSessionRestoreError({ provider: HARNESS_PROVIDERS[kind], message });
          const session = yield* sessions.load(conversationId);
          const backupKey = Option.flatMap(session, (row) => Option.fromNullable(row.backupKey));
          const historyGone =
            Option.isNone(backupKey) &&
            Option.exists(session, ({ resumeState }) => hasEarlierTurns(resumeState));

          if (historyGone) return yield* failure(HISTORY_GONE);

          yield* Option.match(backupKey, {
            onNone: () => Effect.void,
            onSome: (key) => extractBackup(options, key),
          });
          const written = yield* sandbox.executeCommand({
            command: markerCommand(kind, harnessSessionId),
          });

          if (written.exitCode !== 0) return yield* failure(MARKER_FAILED);
        }),
      };
    }),
  },
) {}
