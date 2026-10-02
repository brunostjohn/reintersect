import type {
  HarnessSandboxSessionOptions,
  VercelSandboxCommandOptions,
  VercelSandboxCommandResult,
  VercelSandboxCredentials,
  VercelSandboxGitCloneOptions,
  VercelSandboxInteractiveSession,
  VercelSandboxListFilesOptions,
  VercelSandboxShellCommandOptions,
} from "./types";
import { Buffer } from "node:buffer";
import { Sandbox as SdkSandbox } from "@vercel/sandbox";
import { Array, Clock, Duration, Effect, Redacted, Ref } from "effect";
import { VercelSandboxCommand } from "./command";
import { decodeFileListing, fileListingCommand } from "./fileListing";
import { makeHarnessSandboxSession } from "./harnessSession";
import { clearCredentialRules } from "./networkPolicy";
import { vercelSandboxFiles } from "./sandboxFiles";
import { vercelSandboxSdkEffect } from "./sdk";

const MINIMUM_TIMEOUT_EXTENSION_MS = 60_000;

type VercelSandboxFiles = ReturnType<typeof vercelSandboxFiles>;

const exposedPorts = (sandbox: SdkSandbox) =>
  vercelSandboxSdkEffect({
    operation: "sandbox.routes",
    resourceId: sandbox.name,
    try: () => Promise.resolve(sandbox.routes.map(({ port }) => port)),
  });

const result = async (
  command: Awaited<ReturnType<SdkSandbox["runCommand"]>>,
  signal: AbortSignal,
): Promise<VercelSandboxCommandResult> => {
  const [stdout, stderr] = await Promise.all([
    command.stdout({ signal }),
    command.stderr({ signal }),
  ]);

  return {
    commandId: command.cmdId,
    exitCode: command.exitCode,
    output: `${stdout}${stderr}`,
    stderr,
    stdout,
  };
};

interface VercelSandboxInstanceOptions {
  readonly created: boolean;
  readonly credentials: VercelSandboxCredentials;
  readonly id: string;
  readonly leaseCommitted: Ref.Ref<boolean>;
  readonly sandbox: Ref.Ref<SdkSandbox>;
}

export class VercelSandboxInstance {
  readonly created: boolean;
  readonly id: string;
  readonly readFile: VercelSandboxFiles["readFile"];
  readonly readBinaryFile: VercelSandboxFiles["readBinaryFile"];
  readonly writeFile: VercelSandboxFiles["writeFile"];
  readonly writeFiles: VercelSandboxFiles["writeFiles"];
  readonly deleteFile: VercelSandboxFiles["deleteFile"];
  private readonly credentials: VercelSandboxCredentials;
  private readonly leaseCommitted: Ref.Ref<boolean>;
  private readonly sandbox: Ref.Ref<SdkSandbox>;

  constructor(options: VercelSandboxInstanceOptions) {
    this.created = options.created;
    this.credentials = options.credentials;
    this.id = options.id;
    this.leaseCommitted = options.leaseCommitted;
    this.sandbox = options.sandbox;
    ({
      deleteFile: this.deleteFile,
      readBinaryFile: this.readBinaryFile,
      readFile: this.readFile,
      writeFile: this.writeFile,
      writeFiles: this.writeFiles,
    } = vercelSandboxFiles(options.sandbox));
  }

  get runtimeSession() {
    return Ref.get(this.sandbox).pipe(
      Effect.flatMap((sandbox) =>
        vercelSandboxSdkEffect({
          operation: "sandbox.inspectSession",
          resourceId: sandbox.name,
          try: () => {
            const session = sandbox.currentSession();

            return Promise.resolve({
              id: session.sessionId,
              status: session.status,
              createdAt: session.createdAt,
              expiresAt: sandbox.expiresAt,
            });
          },
        }),
      ),
    );
  }

  readonly domain = (port: number) =>
    Ref.get(this.sandbox).pipe(
      Effect.flatMap((sandbox) =>
        vercelSandboxSdkEffect({
          operation: "sandbox.domain",
          resourceId: sandbox.name,
          try: () => Promise.resolve(sandbox.domain(port)),
        }),
      ),
    );

  readonly ensurePorts = Effect.fn("vercelSandbox.instance.ensurePorts")(function* (
    this: VercelSandboxInstance,
    ports: ReadonlyArray<number>,
  ) {
    const sandbox = yield* Ref.get(this.sandbox);

    const exposed = yield* exposedPorts(sandbox);
    if (Array.isEmptyReadonlyArray(Array.difference(ports, exposed))) return;

    yield* vercelSandboxSdkEffect({
      operation: "sandbox.updatePorts",
      resourceId: sandbox.name,
      try: (signal) => sandbox.update({ ports: Array.union(exposed, ports) }, { signal }),
    });

    const updated = yield* exposedPorts(sandbox);
    if (Array.isEmptyReadonlyArray(Array.difference(ports, updated))) return;

    const refreshed = yield* vercelSandboxSdkEffect({
      operation: "sandbox.refreshRoutes",
      resourceId: sandbox.name,
      try: (signal) =>
        SdkSandbox.get({ ...this.credentials, name: sandbox.name, resume: false, signal }),
    });

    yield* Ref.set(this.sandbox, refreshed);
  });

  readonly harnessSession = Effect.fn("vercelSandbox.instance.harnessSession")(function* (
    this: VercelSandboxInstance,
    options: HarnessSandboxSessionOptions,
  ) {
    const sandbox = yield* Ref.get(this.sandbox);

    return yield* makeHarnessSandboxSession(sandbox, options);
  });

  get start() {
    return Effect.gen(this, function* () {
      const current = yield* Ref.get(this.sandbox);
      if (current.status === "running" || current.status === "pending") return;

      const resumed = yield* vercelSandboxSdkEffect({
        operation: "sandbox.start",
        resourceId: current.name,
        try: (signal) =>
          SdkSandbox.get({
            ...this.credentials,
            name: current.name,
            resume: true,
            signal,
          }),
      });

      yield* Ref.set(this.sandbox, resumed);
    });
  }

  get stop() {
    return Ref.get(this.sandbox).pipe(
      Effect.flatMap((sandbox) =>
        sandbox.status === "stopped"
          ? Effect.void
          : vercelSandboxSdkEffect({
              operation: "sandbox.stop",
              resourceId: sandbox.name,
              try: (signal) => sandbox.stop({ signal }),
            }),
      ),
      Effect.asVoid,
    );
  }

  get commitLease() {
    return Ref.set(this.leaseCommitted, true);
  }

  get clearCredentialRules() {
    return Ref.get(this.sandbox).pipe(Effect.flatMap(clearCredentialRules));
  }

  readonly extendTimeout = Effect.fn("vercelSandbox.instance.extendTimeout")(function* (
    this: VercelSandboxInstance,
    timeoutMs: number,
  ) {
    const sandbox = yield* Ref.get(this.sandbox);
    const now = yield* Clock.currentTimeMillis;

    const remaining = Math.max(0, (sandbox.expiresAt?.getTime() ?? now) - now);
    const extension = Math.max(0, timeoutMs - remaining);

    if (extension < MINIMUM_TIMEOUT_EXTENSION_MS) return;

    yield* vercelSandboxSdkEffect({
      operation: "sandbox.extendTimeout",
      resourceId: sandbox.name,
      try: (signal) => sandbox.currentSession().extendTimeout(extension, { signal }),
    });
  });

  readonly listFiles = Effect.fn("vercelSandbox.instance.listFiles")(function* (
    this: VercelSandboxInstance,
    options: VercelSandboxListFilesOptions,
  ) {
    const sandbox = yield* Ref.get(this.sandbox);

    const listing = yield* this.runCommand(fileListingCommand(options));

    return yield* decodeFileListing({
      directory: options.path,
      limit: options.limit,
      resourceId: sandbox.name,
      result: listing,
    });
  });

  readonly executeCommand = Effect.fn("vercelSandbox.instance.executeCommand")(
    ({ command, cwd, environment, sudo, timeoutMs }: VercelSandboxShellCommandOptions) =>
      this.runCommand({
        args: ["-lc", command],
        command: "/bin/bash",
        cwd,
        environment,
        sudo,
        timeoutMs,
      }),
  );

  readonly runCommand = Effect.fn("vercelSandbox.instance.runCommand")(
    ({ args, command, cwd, environment, sudo, timeoutMs }: VercelSandboxCommandOptions) =>
      Ref.get(this.sandbox).pipe(
        Effect.flatMap((sandbox) =>
          vercelSandboxSdkEffect({
            operation: "command.run",
            resourceId: sandbox.name,
            try: async (signal) => {
              const commandResult = await sandbox.currentSession().runCommand({
                args: args === undefined ? undefined : [...args],
                cmd: command,
                cwd,
                env: environment === undefined ? undefined : { ...environment },
                signal,
                sudo,
                timeoutMs,
              });

              return result(commandResult, signal);
            },
          }),
        ),
      ),
  );

  get openInteractive() {
    return Ref.get(this.sandbox).pipe(
      Effect.flatMap((sandbox) =>
        vercelSandboxSdkEffect({
          operation: "session.openInteractive",
          resourceId: sandbox.name,
          try: async (signal): Promise<VercelSandboxInteractiveSession> => {
            const { url, token } = await sandbox.currentSession().openInteractive({ signal });

            return { url, token: Redacted.make(token) };
          },
        }),
      ),
    );
  }

  readonly startCommand = Effect.fn("vercelSandbox.instance.startCommand")(function* (
    this: VercelSandboxInstance,
    {
      args,
      command,
      cwd,
      environment,
      ownership = "foreground",
      sudo,
      timeoutMs,
    }: VercelSandboxCommandOptions,
  ) {
    const sandbox = yield* Ref.get(this.sandbox);
    const backgroundOwnership = yield* Ref.make(ownership === "background");

    const commandWrapper = yield* Effect.acquireRelease(
      vercelSandboxSdkEffect({
        operation: "command.start",
        resourceId: sandbox.name,
        try: (signal) =>
          sandbox.currentSession().runCommand({
            args: args === undefined ? undefined : [...args],
            cmd: command,
            cwd,
            detached: true,
            env: environment === undefined ? undefined : { ...environment },
            signal,
            sudo,
            timeoutMs,
          }),
      }).pipe(
        Effect.map((sdkCommand) => new VercelSandboxCommand(sdkCommand, backgroundOwnership)),
      ),
      (acquired) => acquired.release,
    );

    return commandWrapper;
  });

  readonly getCommand = Effect.fn("vercelSandbox.instance.getCommand")(function* (
    this: VercelSandboxInstance,
    commandId: string,
  ) {
    const sandbox = yield* Ref.get(this.sandbox);
    const sdkCommand = yield* vercelSandboxSdkEffect({
      operation: "command.get",
      resourceId: commandId,
      try: (signal) => sandbox.currentSession().getCommand(commandId, { signal }),
    });
    const backgroundOwnership = yield* Ref.make(true);

    return new VercelSandboxCommand(sdkCommand, backgroundOwnership);
  });

  readonly gitClone = Effect.fn("vercelSandbox.instance.gitClone")(function* (
    this: VercelSandboxInstance,
    options: VercelSandboxGitCloneOptions,
  ) {
    const authentication =
      options.username === undefined || options.password === undefined
        ? undefined
        : Buffer.from(`${options.username}:${options.password}`).toString("base64");
    const environment =
      authentication === undefined
        ? undefined
        : {
            GIT_CONFIG_COUNT: "1",
            GIT_CONFIG_KEY_0: "http.extraHeader",
            GIT_CONFIG_VALUE_0: `Authorization: Basic ${authentication}`,
          };
    const args = [
      "clone",
      ...(options.depth === undefined ? [] : ["--depth", String(options.depth)]),
      ...(options.branch === undefined ? [] : ["--branch", options.branch]),
      "--",
      options.url,
      options.path,
    ];
    const cloned = yield* this.runCommand({ command: "git", args, environment });

    if (cloned.exitCode !== 0 || options.commitId === undefined) return cloned;

    return yield* this.runCommand({
      args: ["checkout", "--detach", options.commitId],
      command: "git",
      cwd: options.path,
    });
  });

  get release() {
    if (!this.created) return Effect.void;

    return Effect.gen(this, function* () {
      const committed = yield* Ref.get(this.leaseCommitted);
      if (committed) return;

      const sandbox = yield* Ref.get(this.sandbox);
      yield* vercelSandboxSdkEffect({
        operation: "sandbox.deleteUncommitted",
        resourceId: sandbox.name,
        try: (signal) => sandbox.delete({ signal }),
      }).pipe(
        Effect.timeout(Duration.seconds(10)),
        Effect.catchAll((error) =>
          Effect.logWarning("Failed to delete an uncommitted Vercel Sandbox").pipe(
            Effect.annotateLogs({
              errorTag: "_tag" in error ? error._tag : "TimeoutException",
              sandboxId: sandbox.name,
            }),
          ),
        ),
      );
    });
  }
}
