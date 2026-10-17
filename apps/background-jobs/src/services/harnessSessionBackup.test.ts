import type { HarnessKind } from "@reintersect/effect/ai/harness";
import { Buffer } from "node:buffer";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  HarnessSessionRestoreError,
  MissingObjectCause,
  S3Error,
} from "@reintersect/effect/errors";
import {
  S3Service,
  VercelSandbox,
  VercelSandboxFileNotFoundError,
  type VercelSandboxInstance,
} from "@reintersect/effect/services";
import { Duration, Effect, Fiber, Layer, Option, TestClock } from "effect";
import { HarnessSessionBackup } from "./harnessSessionBackup";
import { HarnessSessions } from "./harnessSessions";
import { HARNESS_BACKUP_MAX_BYTES } from "./harnessSessionTypes";

interface Lifecycle {
  readonly ongoingStreamId: string | null;
  readonly generationRequestedAt: Date | null;
}

interface SessionRow {
  readonly harnessSessionId: string;
  readonly backupKey: string | null;
  readonly resumeState: unknown;
}

interface FixtureOptions {
  readonly lifecycles?: ReadonlyArray<Lifecycle>;
  readonly sandboxState?: "Running" | "Stopped" | null;
  readonly session?: SessionRow | null;
  readonly marker?: string | null;
  readonly archiveExit?: number;
  readonly archiveBytes?: number;
  readonly extractExit?: number;
  readonly landedExit?: number;
  readonly downloadFails?: boolean;
  readonly recordSucceeds?: boolean;
}

const IDLE: Lifecycle = { ongoingStreamId: null, generationRequestedAt: null };
const STREAMING: Lifecycle = { ongoingStreamId: "stream-2", generationRequestedAt: null };
const REQUESTED: Lifecycle = { ongoingStreamId: null, generationRequestedAt: new Date(0) };
const SESSION: SessionRow = {
  harnessSessionId: "harness-session-1",
  backupKey: "harness-sessions/org-1/conversation-1/previous.tar.gz",
  resumeState: null,
};
const ARCHIVE = Buffer.from("archive-bytes");

const fixture = (options: FixtureOptions = {}) => {
  const commands: Array<string> = [];
  const written: Array<{ readonly path: string; readonly content: string | Uint8Array }> = [];
  const uploads: Array<{ readonly key: string; readonly contentType: string }> = [];
  const deleted: Array<string> = [];
  const downloaded: Array<string> = [];
  const recorded: Array<{ readonly backupKey: string }> = [];
  const lifecycles = [...(options.lifecycles ?? [IDLE])];
  const binaryReads: Array<string> = [];

  const respond = (command: string) => {
    if (command.includes("tar -czf"))
      return {
        exitCode: options.archiveExit ?? 0,
        stdout: `${options.archiveBytes ?? ARCHIVE.byteLength}\n`,
      };
    if (command.includes("tar -xzf")) return { exitCode: options.extractExit ?? 0, stdout: "" };
    if (command.includes("grep -q")) return { exitCode: options.landedExit ?? 0, stdout: "" };

    return { exitCode: 0, stdout: "" };
  };

  const sandbox = {
    readFile: ({ path }: { readonly path: string }) =>
      options.marker === undefined || options.marker === null
        ? Effect.fail(
            new VercelSandboxFileNotFoundError({
              message: "The sandbox file was not found",
              operation: "filesystem.read",
              resourceId: path,
            }),
          )
        : Effect.succeed(`${options.marker}\n`),
    readBinaryFile: ({ path }: { readonly path: string }) =>
      Effect.sync(() => {
        binaryReads.push(path);

        return ARCHIVE;
      }),
    writeFiles: (files: ReadonlyArray<{ readonly path: string; readonly content: Uint8Array }>) =>
      Effect.sync(() => {
        written.push(...files);
      }),
    executeCommand: ({ command }: { readonly command: string }) =>
      Effect.sync(() => {
        commands.push(command);

        return {
          commandId: `command-${commands.length}`,
          output: "",
          stderr: "",
          ...respond(command),
        };
      }),
  } as unknown as VercelSandboxInstance;

  const session = options.session === undefined ? SESSION : options.session;

  const layer = HarnessSessionBackup.DefaultWithoutDependencies.pipe(
    Layer.provide(
      Layer.mergeAll(
        Layer.succeed(PrismaService, {
          memberAgentConversation: {
            findUnique: () => Effect.sync(() => ({ state: lifecycles.shift() ?? IDLE })),
          },
          memberAgentConversationCodingSandbox: {
            findUnique: () =>
              Effect.succeed(
                options.sandboxState === null
                  ? null
                  : { state: options.sandboxState ?? "Running", vercelSandboxName: "vercel-1" },
              ),
          },
        } as unknown as PrismaService),
        Layer.succeed(HarnessSessions, {
          load: () => Effect.succeed(Option.fromNullable(session)),
          recordBackup: (request: { readonly backupKey: string }) =>
            Effect.sync(() => {
              recorded.push(request);

              return options.recordSucceeds ?? true;
            }),
        } as unknown as HarnessSessions),
        Layer.succeed(S3Service, {
          uploadAgentAttachment: (request: {
            readonly key: string;
            readonly contentType: string;
          }) =>
            Effect.sync(() => {
              uploads.push({ key: request.key, contentType: request.contentType });
            }),
          deleteAgentAttachment: (key: string) =>
            Effect.sync(() => {
              deleted.push(key);
            }),
          readAgentAttachment: (key: string) => {
            downloaded.push(key);

            return options.downloadFails
              ? Effect.fail(
                  new S3Error({ cause: new MissingObjectCause({ message: "The object is gone" }) }),
                )
              : Effect.succeed(new Uint8Array(ARCHIVE));
          },
        } as unknown as S3Service),
        Layer.succeed(VercelSandbox, {
          getSandboxWithoutResume: () => Effect.succeed(sandbox),
        } as unknown as VercelSandbox),
      ),
    ),
  );

  return {
    binaryReads,
    commands,
    deleted,
    downloaded,
    layer,
    recorded,
    sandbox,
    uploads,
    written,
  };
};

type Fixture = ReturnType<typeof fixture>;

const backup = (test: Fixture, kind: HarnessKind = "claudeCode") =>
  HarnessSessionBackup.pipe(
    Effect.flatMap((harnessBackup) =>
      harnessBackup.backup({ conversationId: "conversation-1", organizationId: "org-1", kind }),
    ),
    Effect.provide(test.layer),
  );

const restore = (test: Fixture, kind: HarnessKind = "claudeCode") =>
  HarnessSessionBackup.pipe(
    Effect.flatMap((harnessBackup) =>
      harnessBackup.restoreIfNeeded({
        conversationId: "conversation-1",
        sandbox: test.sandbox,
        kind,
        harnessSessionId: "harness-session-1",
      }),
    ),
    Effect.provide(test.layer),
  );

const archiveCommandOf = (test: Fixture) =>
  test.commands.find((command) => command.includes("tar -czf")) ?? "";

describe("HarnessSessionBackup.backup", () => {
  it.effect("waits out a turn that ends soon and then backs up", () =>
    Effect.gen(function* () {
      const test = fixture({
        lifecycles: [STREAMING, REQUESTED, IDLE],
        marker: "harness-session-1",
      });

      const fiber = yield* Effect.fork(backup(test));

      yield* TestClock.adjust(Duration.minutes(1));

      expect(yield* Fiber.join(fiber)).toBe("saved");
      expect(test.uploads).toHaveLength(1);
    }),
  );

  it.effect("gives up as busy when a generation outlasts every recheck", () =>
    Effect.gen(function* () {
      const test = fixture({
        lifecycles: [STREAMING, STREAMING, REQUESTED, STREAMING, STREAMING, IDLE],
        marker: "harness-session-1",
      });

      const fiber = yield* Effect.fork(backup(test));

      yield* TestClock.adjust(Duration.minutes(5));

      expect(yield* Fiber.join(fiber)).toBe("busy");
      expect(test.commands).toStrictEqual([]);
      expect(test.uploads).toStrictEqual([]);
    }),
  );

  it.effect("returns early without a running sandbox or a session row", () =>
    Effect.gen(function* () {
      const stopped = fixture({ sandboxState: "Stopped", marker: "harness-session-1" });
      const missingSandbox = fixture({ sandboxState: null, marker: "harness-session-1" });
      const missingSession = fixture({ session: null, marker: "harness-session-1" });

      expect(yield* backup(stopped)).toBe("unavailable");
      expect(yield* backup(missingSandbox)).toBe("unavailable");
      expect(yield* backup(missingSession)).toBe("unavailable");
      expect(
        [stopped, missingSandbox, missingSession].flatMap(({ commands }) => commands),
      ).toStrictEqual([]);
    }),
  );

  it.effect("leaves the stored backup alone when the sandbox holds another session", () =>
    Effect.gen(function* () {
      const unmarked = fixture({ marker: null });
      const foreign = fixture({ marker: "harness-session-0" });

      expect(yield* backup(unmarked)).toBe("foreign");
      expect(yield* backup(foreign)).toBe("foreign");
      expect([...unmarked.commands, ...foreign.commands]).toStrictEqual([]);
    }),
  );

  it.effect("uploads a new revision, swaps the key and deletes the previous object", () =>
    Effect.gen(function* () {
      const test = fixture({ marker: "harness-session-1" });

      expect(yield* backup(test)).toBe("saved");

      const [upload] = test.uploads;

      expect(upload?.key).toMatch(/^harness-sessions\/org-1\/conversation-1\/[a-z0-9]+\.tar\.gz$/u);
      expect(upload?.contentType).toBe("application/gzip");
      expect(test.recorded).toStrictEqual([
        expect.objectContaining({ conversationId: "conversation-1", backupKey: upload?.key }),
      ]);
      expect(test.deleted).toStrictEqual([SESSION.backupKey]);
      expect(test.commands.at(-1)).toMatch(/^rm -f -- '\/tmp\/reintersect-harness-backup-/u);
    }),
  );

  it.effect("archives only the session paths of the harness", () =>
    Effect.gen(function* () {
      const claude = fixture({ marker: "harness-session-1" });
      const codex = fixture({ marker: "harness-session-1" });

      yield* backup(claude, "claudeCode");
      yield* backup(codex, "codex");

      expect(archiveCommandOf(claude)).toContain(
        "for path in 'claudeCode/projects' 'claudeCode/todos' 'claudeCode/tasks'; do",
      );
      expect(archiveCommandOf(codex)).toContain("for path in 'codex/sessions'; do");
      expect(archiveCommandOf(codex)).not.toContain(".tmp");
      expect(archiveCommandOf(codex)).toContain("cd '/reintersect/.reintersect-harness' &&");
    }),
  );

  it.effect("skips an archive over the size limit without reading it", () =>
    Effect.gen(function* () {
      const test = fixture({
        marker: "harness-session-1",
        archiveBytes: HARNESS_BACKUP_MAX_BYTES + 1,
      });

      expect(yield* backup(test)).toBe("oversized");
      expect(test.binaryReads).toStrictEqual([]);
      expect(test.uploads).toStrictEqual([]);
      expect(test.commands.at(-1)).toMatch(/^rm -f -- /u);
    }),
  );

  it.effect("skips a sandbox with no session files yet", () =>
    Effect.gen(function* () {
      const test = fixture({ marker: "harness-session-1", archiveExit: 3 });

      expect(yield* backup(test)).toBe("empty");
      expect(test.uploads).toStrictEqual([]);
    }),
  );

  it.effect("discards the archive when a generation started while it was taken", () =>
    Effect.gen(function* () {
      const test = fixture({ marker: "harness-session-1", lifecycles: [IDLE, STREAMING] });

      expect(yield* backup(test)).toBe("discarded");
      expect(test.binaryReads).toHaveLength(1);
      expect(test.uploads).toStrictEqual([]);
      expect(test.recorded).toStrictEqual([]);
      expect(test.deleted).toStrictEqual([]);
      expect(test.commands.at(-1)).toMatch(/^rm -f -- /u);
    }),
  );

  it.effect("deletes its own upload when the session was reset meanwhile", () =>
    Effect.gen(function* () {
      const test = fixture({ marker: "harness-session-1", recordSucceeds: false });

      expect(yield* backup(test)).toBe("discarded");
      expect(test.deleted).toStrictEqual([test.uploads[0]?.key]);
    }),
  );

  it.effect("fails when the archive command fails and still removes the archive", () =>
    Effect.gen(function* () {
      const test = fixture({ marker: "harness-session-1", archiveExit: 2 });

      const error = yield* backup(test).pipe(Effect.flip);

      expect(error._tag).toBe("HarnessSessionBackupError");
      expect(test.commands.at(-1)).toMatch(/^rm -f -- /u);
    }),
  );
});

describe("HarnessSessionBackup.restoreIfNeeded", () => {
  it.effect("does nothing when the sandbox already holds the session", () =>
    Effect.gen(function* () {
      const test = fixture({ marker: "harness-session-1" });

      yield* restore(test);

      expect(test.commands).toStrictEqual([]);
      expect(test.downloaded).toStrictEqual([]);
    }),
  );

  it.effect("restores the backup into a replaced sandbox and then writes the marker", () =>
    Effect.gen(function* () {
      const test = fixture({ marker: null });

      yield* restore(test, "codex");

      const [archive] = test.written;

      expect(test.downloaded).toStrictEqual([SESSION.backupKey]);
      expect(archive?.path).toMatch(/^\/tmp\/reintersect-harness-restore-[a-z0-9]+\.tar\.gz$/u);
      expect(test.commands).toStrictEqual([
        `mkdir -p '/reintersect/.reintersect-harness' && tar -xzf '${archive?.path}' -C '/reintersect/.reintersect-harness'`,
        "cd '/reintersect/.reintersect-harness' && for path in 'codex/sessions'; do [ -e \"$path\" ] && find \"$path\" -type f -print -quit; done | grep -q .",
        `rm -f -- '${archive?.path}'`,
        "mkdir -p '/reintersect/.reintersect-harness/codex' && printf '%s' 'harness-session-1' > '/reintersect/.reintersect-harness/codex/.reintersect-session'",
      ]);
    }),
  );

  it.effect("fails typed when earlier turns exist but no backup does", () =>
    Effect.forEach(
      [
        { kind: "claudeCode", resumeState: { data: { claudeSessionId: "claude-1" } } },
        { kind: "codex", resumeState: { threadId: "thread-1" } },
      ] as const,
      ({ kind, resumeState }) =>
        Effect.gen(function* () {
          const test = fixture({
            marker: null,
            session: { harnessSessionId: "harness-session-1", backupKey: null, resumeState },
          });

          const error = yield* restore(test, kind).pipe(Effect.flip);

          expect(error).toBeInstanceOf(HarnessSessionRestoreError);
          expect(test.commands).toStrictEqual([]);
        }),
      { discard: true },
    ),
  );

  it.effect("writes the marker for a brand new session with nothing to restore", () =>
    Effect.gen(function* () {
      const test = fixture({
        marker: "harness-session-0",
        session: { harnessSessionId: "harness-session-1", backupKey: null, resumeState: null },
      });

      yield* restore(test);

      expect(test.downloaded).toStrictEqual([]);
      expect(test.commands).toStrictEqual([
        "mkdir -p '/reintersect/.reintersect-harness/claudeCode' && printf '%s' 'harness-session-1' > '/reintersect/.reintersect-harness/claudeCode/.reintersect-session'",
      ]);
    }),
  );

  it.effect("fails typed when extraction fails or lands nothing, without writing the marker", () =>
    Effect.forEach(
      [{ extractExit: 2 }, { landedExit: 1 }, { downloadFails: true }],
      (failure) =>
        Effect.gen(function* () {
          const test = fixture({ marker: null, ...failure });

          const error = yield* restore(test).pipe(Effect.flip);

          expect(error).toBeInstanceOf(HarnessSessionRestoreError);
          expect(error).toMatchObject({ provider: "AnthropicClaudeCode" });
          expect(test.commands.some((command) => command.includes("printf"))).toBe(false);
          expect(test.commands.some((command) => command.startsWith("rm -f -- "))).toBe(true);
        }),
      { discard: true },
    ),
  );
});
