import type { Command } from "@vercel/sandbox";
import type { VercelSandboxCommandLogs, VercelSandboxCommandResult } from "./types";
import { Duration, Effect, Ref } from "effect";
import { vercelSandboxSdkEffect } from "./sdk";

const commandResult = async (
  command: Command,
  exitCode: number,
  signal: AbortSignal,
): Promise<VercelSandboxCommandResult> => {
  const [stdout, stderr] = await Promise.all([
    command.stdout({ signal }),
    command.stderr({ signal }),
  ]);

  return {
    commandId: command.cmdId,
    exitCode,
    output: `${stdout}${stderr}`,
    stderr,
    stdout,
  };
};

export class VercelSandboxCommand {
  constructor(
    private readonly command: Command,
    private readonly backgroundOwnership: Ref.Ref<boolean>,
  ) {}

  get id() {
    return this.command.cmdId;
  }

  get exitCode() {
    return this.command.exitCode;
  }

  get status() {
    return this.command.exitCode === null ? "running" : "finished";
  }

  get wait() {
    return vercelSandboxSdkEffect({
      operation: "command.wait",
      resourceId: this.id,
      try: async (signal) => {
        const finished = await this.command.wait({ signal });

        return commandResult(finished, finished.exitCode, signal);
      },
    });
  }

  get getLogs() {
    return vercelSandboxSdkEffect({
      operation: "command.logs",
      resourceId: this.id,
      try: async (signal): Promise<VercelSandboxCommandLogs> => {
        const [stdout, stderr] = await Promise.all([
          this.command.stdout({ signal }),
          this.command.stderr({ signal }),
        ]);

        return { output: `${stdout}${stderr}`, stderr, stdout };
      },
    });
  }

  get stop() {
    return vercelSandboxSdkEffect({
      operation: "command.stop",
      resourceId: this.id,
      try: (signal) => this.command.kill(undefined, { abortSignal: signal }),
    });
  }

  get transferToBackground() {
    return Ref.set(this.backgroundOwnership, true);
  }

  get release() {
    return Ref.get(this.backgroundOwnership).pipe(
      Effect.flatMap((background) => (background ? Effect.void : this.stop)),
      Effect.catchTag("VercelSandboxCommandNotFoundError", () => Effect.void),
      Effect.timeout(Duration.seconds(10)),
      Effect.catchAll((error) =>
        Effect.logWarning("Failed to stop a foreground Vercel Sandbox command").pipe(
          Effect.annotateLogs({
            commandId: this.id,
            errorTag: "_tag" in error ? error._tag : "TimeoutException",
          }),
        ),
      ),
    );
  }
}
