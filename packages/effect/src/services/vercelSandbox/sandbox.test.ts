import type { Command, Sandbox as SdkSandbox } from "@vercel/sandbox";
import { describe, expect, it } from "@effect/vitest";
import { APIError } from "@vercel/sandbox";
import { Chunk, Effect, Exit, Fiber, Logger, Redacted, Ref, Stream } from "effect";
import { beforeEach, vi } from "vitest";
import { VercelSandboxCommand } from "./command";
import { LIST_FILES_SCRIPT_PATH } from "./fileListing";
import { VercelSandboxInstance } from "./sandbox";

const get = vi.hoisted(() => vi.fn());

vi.mock("@vercel/sandbox", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vercel/sandbox")>()),
  Sandbox: { get },
}));

beforeEach(() => {
  get.mockReset();
});

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

interface SandboxRoute {
  readonly port: number;
  readonly subdomain: string;
}

const routesFor = (ports: ReadonlyArray<number>) =>
  ports.map((port) => ({ port, subdomain: `port-${port}` }));

function domain(this: { routes: ReadonlyArray<SandboxRoute> }, port: number) {
  const route = this.routes.find((candidate) => candidate.port === port);
  if (route === undefined) throw new Error(`No route for port ${port}`);

  return `https://${route.subdomain}.vercel.run`;
}

interface RunCommandRequest {
  readonly args?: ReadonlyArray<string>;
  readonly cmd: string;
  readonly detached?: boolean;
  readonly signal?: AbortSignal;
  readonly sudo?: boolean;
}

const credentials = { projectId: "project", teamId: "team", token: "token" };
const LISTING_FIXTURE = "d\t755\t4096\tsrc\0f\t644\t120\tsrc/index.ts\0";

const captureLogs = (logs: CapturedLog[]) =>
  Logger.replace(
    Logger.defaultLogger,
    Logger.make(({ logLevel, message }) => {
      logs.push({ level: logLevel.label, message });
    }),
  );

const finishedCommand = (exitCode: number, stdout: string) => ({
  cmdId: "command",
  exitCode,
  stderr: () => Promise.resolve(""),
  stdout: () => Promise.resolve(stdout),
});

const makeInstance = (sdkSandbox: SdkSandbox, created: boolean) =>
  Effect.gen(function* () {
    const sandbox = yield* Ref.make({
      ...sdkSandbox,
      currentSession: sdkSandbox.currentSession ?? (() => sdkSandbox),
    } as SdkSandbox);
    const leaseCommitted = yield* Ref.make(false);

    return new VercelSandboxInstance({
      created,
      credentials,
      id: "sandbox",
      leaseCommitted,
      sandbox,
    });
  });

describe("VercelSandboxInstance", () => {
  it.scoped(
    "runs foreground and background commands against the current session without resuming",
    () =>
      Effect.gen(function* () {
        const requests: RunCommandRequest[] = [];
        const sdkSandbox = {
          name: "sandbox",
          runCommand: () => Promise.reject(new Error("SDK auto-resume wrapper must not run")),
          currentSession: () => ({
            runCommand: (request: RunCommandRequest) => {
              requests.push(request);

              return Promise.resolve(finishedCommand(0, "snapshot"));
            },
          }),
        } as unknown as SdkSandbox;
        const sandbox = yield* makeInstance(sdkSandbox, false);

        yield* sandbox.executeCommand({ command: "read-command-snapshot" });
        yield* sandbox.startCommand({ command: "managed-caddy", ownership: "background" });

        expect(requests).toHaveLength(2);
        expect(requests[0]?.detached).toBeUndefined();
        expect(requests[1]?.detached).toBe(true);
      }),
  );

  it.scoped("removes secret-bearing SDK command errors before returning or logging them", () =>
    Effect.gen(function* () {
      const secret = "gateway-private-environment-secret";
      const logs: CapturedLog[] = [];
      const sdkSandbox = {
        name: "sandbox",
        runCommand: () => Promise.reject(new Error(`Rejected environment: ${secret}`)),
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);
      const failure = yield* sandbox
        .startCommand({
          command: "/managed/caddy",
          environment: { REINTERSECT_PREVIEW_SECRET: secret },
          ownership: "background",
        })
        .pipe(
          Effect.tapErrorCause((cause) => Effect.logWarning("Command start failed", cause)),
          Effect.flip,
          Effect.provide(captureLogs(logs)),
        );
      expect(failure._tag).toBe("VercelSandboxOperationFailedError");
      expect(JSON.stringify({ failure, logs })).not.toContain(secret);
    }),
  );

  it.effect(
    "renews the current session directly without invoking the SDK auto-resume wrapper",
    () =>
      Effect.gen(function* () {
        const calls = { count: 0 };
        const sdkSandbox = {
          name: "sandbox",
          extendTimeout: () => Promise.reject(new Error("The auto-resume wrapper must never run")),
          currentSession: () => ({
            extendTimeout: () => {
              calls.count += 1;
              return Promise.resolve();
            },
          }),
        } as unknown as SdkSandbox;
        const sandbox = yield* makeInstance(sdkSandbox, false);
        yield* sandbox.extendTimeout(30 * 60 * 1000);
        expect(calls.count).toBe(1);
      }),
  );

  it.effect("uses actual VM identity and exposes a missing port without dropping others", () =>
    Effect.gen(function* () {
      const calls: Array<unknown> = [];
      const createdAt = new Date(1234);
      const sdkSandbox = {
        name: "logical-sandbox",
        expiresAt: new Date(5678),
        routes: routesFor([3199]),
        currentSession: () => ({ sessionId: "actual-vm-session", status: "running", createdAt }),
        domain,
        update(
          this: { routes: ReadonlyArray<SandboxRoute> },
          data: { ports: ReadonlyArray<number> },
          options: { signal: AbortSignal },
        ) {
          calls.push(data);
          expect(options.signal).toBeInstanceOf(AbortSignal);
          this.routes = routesFor(data.ports);

          return Promise.resolve();
        },
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      expect(yield* sandbox.runtimeSession).toEqual({
        id: "actual-vm-session",
        status: "running",
        createdAt,
        expiresAt: new Date(5678),
      });

      yield* sandbox.ensurePorts([3198]);

      expect(calls).toEqual([{ ports: [3199, 3198] }]);
      expect(yield* sandbox.domain(3198)).toBe("https://port-3198.vercel.run");
      expect(yield* sandbox.domain(3199)).toBe("https://port-3199.vercel.run");
      expect(get).not.toHaveBeenCalled();
    }),
  );

  it.effect("leaves the exposed ports alone when every requested port is present", () =>
    Effect.gen(function* () {
      const calls: Array<unknown> = [];
      const sdkSandbox = {
        name: "sandbox",
        routes: routesFor([3199, 3198]),
        update: (data: unknown) => {
          calls.push(data);

          return Promise.resolve();
        },
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      yield* sandbox.ensurePorts([3199]);
      yield* sandbox.ensurePorts([3198, 3199]);

      expect(calls).toEqual([]);
    }),
  );

  it.effect("reloads the sandbox when an update leaves its routes stale", () =>
    Effect.gen(function* () {
      const reloaded = { name: "sandbox", routes: routesFor([3199, 3198]), domain };
      get.mockResolvedValue(reloaded);
      const sdkSandbox = {
        name: "sandbox",
        routes: routesFor([3199]),
        domain,
        update: () => Promise.resolve(),
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      yield* sandbox.ensurePorts([3198]);

      expect(get).toHaveBeenCalledWith(
        expect.objectContaining({ name: "sandbox", resume: false, token: "token" }),
      );
      expect(yield* sandbox.domain(3198)).toBe("https://port-3198.vercel.run");
    }),
  );

  it.effect("opens an interactive session on the current session without resuming", () =>
    Effect.gen(function* () {
      const token = "pty-secret-token";
      const signals: Array<AbortSignal | undefined> = [];
      const sdkSandbox = {
        name: "sandbox",
        openInteractive: () => Promise.reject(new Error("The auto-resume wrapper must never run")),
        currentSession: () => ({
          openInteractive: (options?: { signal?: AbortSignal }) => {
            signals.push(options?.signal);

            return Promise.resolve({ url: "wss://sb.vercel.run/pty", token });
          },
        }),
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      const session = yield* sandbox.openInteractive;

      expect(session.url).toBe("wss://sb.vercel.run/pty");
      expect(Redacted.value(session.token)).toBe(token);
      expect(JSON.stringify(session)).not.toContain(token);
      expect(String(session.token)).not.toContain(token);
      expect(signals[0]).toBeInstanceOf(AbortSignal);
    }),
  );

  it.effect("maps missing and conflicting interactive sessions to semantic errors", () =>
    Effect.gen(function* () {
      const failWith = (status: number) =>
        makeInstance(
          {
            name: "sandbox",
            currentSession: () => ({
              openInteractive: () => Promise.reject(new APIError(new Response("", { status }))),
            }),
          } as unknown as SdkSandbox,
          false,
        ).pipe(Effect.flatMap((sandbox) => Effect.flip(sandbox.openInteractive)));

      const missing = yield* failWith(404);
      const conflict = yield* failWith(409);

      expect(missing._tag).toBe("VercelSandboxNotFoundError");
      expect(missing.operation).toBe("session.openInteractive");
      expect(conflict._tag).toBe("VercelSandboxConflictError");
    }),
  );

  it.effect("deletes an uncommitted newly-created sandbox on release", () =>
    Effect.gen(function* () {
      const deleted = { count: 0 };
      const sdkSandbox = {
        delete: () => {
          deleted.count += 1;

          return Promise.resolve();
        },
        name: "sandbox",
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, true);

      yield* sandbox.release;

      expect(deleted.count).toBe(1);
    }),
  );

  it.effect("preserves established and committed sandboxes on release", () =>
    Effect.gen(function* () {
      const deleted = { count: 0 };
      const sdkSandbox = {
        delete: () => {
          deleted.count += 1;

          return Promise.resolve();
        },
        name: "sandbox",
      } as unknown as SdkSandbox;
      const established = yield* makeInstance(sdkSandbox, false);
      const committed = yield* makeInstance(sdkSandbox, true);

      yield* committed.commitLease;
      yield* established.release;
      yield* committed.release;

      expect(deleted.count).toBe(0);
    }),
  );

  it.effect("passes an Effect-managed abort signal to filesystem operations", () =>
    Effect.gen(function* () {
      const received = { signal: undefined as AbortSignal | undefined };
      const sdkSandbox = {
        fs: {
          readFile: (_path: string, options: { signal?: AbortSignal }) => {
            received.signal = options.signal;

            return Promise.resolve("content");
          },
        },
        name: "sandbox",
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      const content = yield* sandbox.readFile({ path: "/workspace/file.ts" });

      expect(content).toBe("content");
      expect(received.signal).toBeInstanceOf(AbortSignal);
    }),
  );

  it.effect("packages text writes as exact UTF-8 bytes", () =>
    Effect.gen(function* () {
      const received = {
        content: undefined as Buffer | undefined,
        signal: undefined as AbortSignal | undefined,
      };
      const sdkSandbox = {
        name: "sandbox",
        writeFiles: (
          files: ReadonlyArray<{ content: Buffer }>,
          options: { signal?: AbortSignal },
        ) => {
          received.content = files[0]?.content;
          received.signal = options.signal;

          return Promise.resolve();
        },
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      yield* sandbox.writeFile({ path: "/workspace/file.ts", content: "const face = '😀';" });

      expect(Buffer.isBuffer(received.content)).toBe(true);
      expect(received.content?.toString("utf8")).toBe("const face = '😀';");
      expect(received.content?.byteLength).toBe(Buffer.byteLength("const face = '😀';"));
      expect(received.signal).toBeInstanceOf(AbortSignal);
    }),
  );

  it.effect("reads binary files with an Effect-managed abort signal", () =>
    Effect.gen(function* () {
      const received = {
        encoding: undefined as null | undefined,
        signal: undefined as AbortSignal | undefined,
      };
      const expected = Buffer.from([0, 255, 10]);
      const sdkSandbox = {
        fs: {
          readFile: (_path: string, options: { encoding: null; signal?: AbortSignal }) => {
            received.encoding = options.encoding;
            received.signal = options.signal;

            return Promise.resolve(expected);
          },
        },
        name: "sandbox",
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      const content = yield* sandbox.readBinaryFile({ path: "/workspace/file.bin" });

      expect(content).toEqual(expected);
      expect(received.encoding).toBeNull();
      expect(received.signal).toBeInstanceOf(AbortSignal);
    }),
  );

  it.effect("maps missing binary files to the filesystem error", () =>
    Effect.gen(function* () {
      const missing = Object.assign(new Error("missing"), { code: "ENOENT" });
      const sdkSandbox = {
        fs: { readFile: () => Promise.reject(missing) },
        name: "sandbox",
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      const error = yield* sandbox
        .readBinaryFile({ path: "/workspace/missing.bin" })
        .pipe(Effect.flip);

      expect(error._tag).toBe("VercelSandboxFileNotFoundError");
    }),
  );

  it.effect("forwards privileged structured and shell commands", () =>
    Effect.gen(function* () {
      const requests: RunCommandRequest[] = [];
      const sdkSandbox = {
        name: "sandbox",
        runCommand: (request: RunCommandRequest) => {
          requests.push(request);
          return Promise.resolve(finishedCommand(0, ""));
        },
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      yield* sandbox.runCommand({ command: "mkdir", args: ["-p", "/mnt/data"], sudo: true });
      yield* sandbox.executeCommand({ command: "mountpoint -q /mnt/data", sudo: true });

      expect(requests).toHaveLength(2);
      expect(requests[0]).toMatchObject({ cmd: "mkdir", sudo: true });
      expect(requests[1]).toMatchObject({
        args: ["-lc", "mountpoint -q /mnt/data"],
        cmd: "/bin/bash",
        sudo: true,
      });
    }),
  );

  it.scoped("forwards sudo to detached commands", () =>
    Effect.gen(function* () {
      const received = { request: undefined as RunCommandRequest | undefined };
      const sdkSandbox = {
        name: "sandbox",
        runCommand: (request: RunCommandRequest) => {
          received.request = request;
          return Promise.resolve(finishedCommand(0, "") as unknown as Command);
        },
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      yield* sandbox.startCommand({ command: "mount-s3", ownership: "background", sudo: true });

      expect(received.request).toMatchObject({
        cmd: "mount-s3",
        detached: true,
        sudo: true,
      });
    }),
  );

  it.effect("aborts an interrupted binary read", () =>
    Effect.gen(function* () {
      const received = { signal: undefined as AbortSignal | undefined };
      const sdkSandbox = {
        fs: {
          readFile: (_path: string, options: { signal?: AbortSignal }) => {
            received.signal = options.signal;

            return new Promise((_resolve, reject) =>
              options.signal?.addEventListener("abort", () => reject(options.signal?.reason), {
                once: true,
              }),
            );
          },
        },
        name: "sandbox",
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);
      const fiber = yield* Effect.fork(sandbox.readBinaryFile({ path: "/workspace/blocked.bin" }));
      yield* Effect.yieldNow();

      yield* Fiber.interrupt(fiber);

      expect(received.signal?.aborted).toBe(true);
    }),
  );

  it.effect("lists files through one find command with an Effect-managed abort signal", () =>
    Effect.gen(function* () {
      const received = { request: undefined as RunCommandRequest | undefined };
      const sdkSandbox = {
        name: "sandbox",
        runCommand: (request: RunCommandRequest) => {
          received.request = request;

          return Promise.resolve(finishedCommand(0, LISTING_FIXTURE));
        },
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      const { entries } = yield* sandbox.listFiles({
        depth: 2,
        path: "/workspace/repo",
        prune: [".git"],
      });

      expect(received.request?.cmd).toBe("/bin/bash");
      expect(received.request?.args).toEqual([
        LIST_FILES_SCRIPT_PATH,
        "/workspace/repo",
        "2",
        "100001",
        "false",
        "1",
        ".git",
        "0",
        "0",
      ]);
      expect(received.request?.signal).toBeInstanceOf(AbortSignal);
      expect(entries.map((entry) => entry.path)).toEqual([
        "/workspace/repo/src",
        "/workspace/repo/src/index.ts",
      ]);
      expect(entries[0]?.isDirectory).toBe(true);
      expect(entries[1]?.size).toBe(120);
    }),
  );

  it.effect("aborts an interrupted listing", () =>
    Effect.gen(function* () {
      const received = { signal: undefined as AbortSignal | undefined };
      const sdkSandbox = {
        name: "sandbox",
        runCommand: (request: RunCommandRequest) => {
          received.signal = request.signal;

          return new Promise((_resolve, reject) =>
            request.signal?.addEventListener("abort", () => reject(request.signal?.reason), {
              once: true,
            }),
          );
        },
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);
      const fiber = yield* Effect.fork(sandbox.listFiles({ path: "/workspace/repo" }));
      yield* Effect.yieldNow();

      yield* Fiber.interrupt(fiber);

      expect(received.signal?.aborted).toBe(true);
    }),
  );

  it.effect("maps a missing listing directory to the filesystem error", () =>
    Effect.gen(function* () {
      const sdkSandbox = {
        name: "sandbox",
        runCommand: () => Promise.resolve(finishedCommand(2, "")),
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      const error = yield* sandbox.listFiles({ path: "/workspace/missing" }).pipe(Effect.flip);

      expect(error._tag).toBe("VercelSandboxFileNotFoundError");
    }),
  );

  it.effect("extends the active session deadline with an Effect-managed abort signal", () =>
    Effect.gen(function* () {
      const received = { duration: 0, signal: undefined as AbortSignal | undefined };
      const sdkSandbox = {
        currentSession: () => ({
          extendTimeout: (duration: number, options: { signal?: AbortSignal }) => {
            received.duration = duration;
            received.signal = options.signal;

            return Promise.resolve();
          },
        }),
        name: "sandbox",
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      yield* sandbox.extendTimeout(30 * 60 * 1000);

      expect(received.duration).toBe(30 * 60 * 1000);
      expect(received.signal).toBeInstanceOf(AbortSignal);
    }),
  );

  it.effect("only extends the session by the missing duration", () =>
    Effect.gen(function* () {
      const received = { duration: 0 };
      const sdkSandbox = {
        expiresAt: new Date(20 * 60 * 1000),
        currentSession: () => ({
          extendTimeout: (duration: number) => {
            received.duration = duration;

            return Promise.resolve();
          },
        }),
        name: "sandbox",
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      yield* sandbox.extendTimeout(30 * 60 * 1000);

      expect(received.duration).toBeGreaterThanOrEqual(9 * 60 * 1000);
      expect(received.duration).toBeLessThanOrEqual(10 * 60 * 1000);
    }),
  );

  it.effect("does not extend a fresh session for negligible clock drift", () =>
    Effect.gen(function* () {
      const received = { count: 0 };
      const sdkSandbox = {
        expiresAt: new Date(29 * 60 * 1000 + 30_000),
        currentSession: () => ({
          extendTimeout: () => {
            received.count += 1;

            return Promise.resolve();
          },
        }),
        name: "sandbox",
      } as unknown as SdkSandbox;
      const sandbox = yield* makeInstance(sdkSandbox, false);

      yield* sandbox.extendTimeout(30 * 60 * 1000);

      expect(received.count).toBe(0);
    }),
  );
});

describe("VercelSandboxCommand", () => {
  it.effect("stops foreground commands and preserves transferred background commands", () =>
    Effect.gen(function* () {
      const killed = { count: 0 };
      const sdkCommand = {
        cmdId: "command",
        exitCode: null,
        kill: () => {
          killed.count += 1;

          return Promise.resolve();
        },
      } as unknown as Command;
      const foregroundOwnership = yield* Ref.make(false);
      const backgroundOwnership = yield* Ref.make(false);

      const foreground = new VercelSandboxCommand(sdkCommand, foregroundOwnership);
      const background = new VercelSandboxCommand(sdkCommand, backgroundOwnership);

      yield* foreground.release;
      yield* background.transferToBackground;
      yield* background.release;

      expect(killed.count).toBe(1);
    }),
  );

  it.effect("releases an already-exited foreground command silently", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];
      const killed = { count: 0 };
      const sdkCommand = {
        cmdId: "command",
        exitCode: 0,
        kill: () => {
          killed.count += 1;

          return Promise.reject(new APIError(new Response("", { status: 404 })));
        },
      } as unknown as Command;
      const foregroundOwnership = yield* Ref.make(false);
      const foreground = new VercelSandboxCommand(sdkCommand, foregroundOwnership);

      yield* foreground.release.pipe(Effect.provide(captureLogs(logs)));

      expect(killed.count).toBe(1);
      expect(logs).toHaveLength(0);
    }),
  );

  it.effect("warns when stopping a foreground command fails", () =>
    Effect.gen(function* () {
      const logs: CapturedLog[] = [];
      const sdkCommand = {
        cmdId: "command",
        exitCode: null,
        kill: () => Promise.reject(new APIError(new Response("", { status: 500 }))),
      } as unknown as Command;
      const foregroundOwnership = yield* Ref.make(false);
      const foreground = new VercelSandboxCommand(sdkCommand, foregroundOwnership);

      yield* foreground.release.pipe(Effect.provide(captureLogs(logs)));

      expect(logs).toHaveLength(1);
      expect(logs[0]?.level).toBe("WARN");
      expect(logs[0]?.message).toEqual(["Failed to stop a foreground Vercel Sandbox command"]);
    }),
  );

  it.effect("follows the command's logs live and stops reading once the reader leaves", () =>
    Effect.gen(function* () {
      const reads: AbortSignal[] = [];
      const sdkCommand = {
        cmdId: "command",
        exitCode: null,
        logs: ({ signal }: { readonly signal: AbortSignal }) => {
          reads.push(signal);

          return (async function* () {
            yield { stream: "stdout", data: "one\n" };
            yield { stream: "stderr", data: "two\n" };
            await new Promise((_resolve, reject) => {
              signal.addEventListener("abort", () => reject(new Error("aborted")));
            });
          })();
        },
      } as unknown as Command;
      const command = new VercelSandboxCommand(sdkCommand, yield* Ref.make(false));

      const logs = yield* Stream.runCollect(Stream.take(command.followLogs, 2));

      expect(Chunk.toReadonlyArray(logs)).toStrictEqual([
        { stream: "stdout", data: "one\n" },
        { stream: "stderr", data: "two\n" },
      ]);
      expect(reads.map(({ aborted }) => aborted)).toStrictEqual([true]);
    }),
  );

  it.effect("ends with the command and fails when the log read breaks", () =>
    Effect.gen(function* () {
      const logsThen = (data: string, failure?: Error) =>
        (async function* () {
          for await (const line of [data]) yield { stream: "stdout", data: line };

          if (failure !== undefined) throw failure;
        })();
      const exited = {
        cmdId: "command",
        exitCode: 0,
        logs: () => logsThen("done\n"),
      } as unknown as Command;
      const broken = {
        cmdId: "command",
        exitCode: null,
        logs: () => logsThen("partial", new APIError(new Response("", { status: 500 }))),
      } as unknown as Command;

      const ended = yield* Stream.runCollect(
        new VercelSandboxCommand(exited, yield* Ref.make(false)).followLogs,
      );
      const failed = yield* Stream.runCollect(
        new VercelSandboxCommand(broken, yield* Ref.make(false)).followLogs,
      ).pipe(Effect.exit);

      expect(Chunk.toReadonlyArray(ended)).toStrictEqual([{ stream: "stdout", data: "done\n" }]);
      expect(Exit.isFailure(failed)).toBe(true);
    }),
  );
});
