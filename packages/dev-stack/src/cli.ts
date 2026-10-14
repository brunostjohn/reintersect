import { Console, Effect } from "effect";
import { syncDatabase } from "#database";
import { destroyAllStacks } from "#destroy-all";
import { printLease, printStackStatus, printUrls, printValue } from "#display";
import { e2eBuild, e2eServices, runE2e } from "#e2e";
import { runGarbageCollection } from "#gc";
import { inspectStackHealth } from "#health";
import { execInStack, stackLogs, stackLogsJson, tunnelStack } from "#operations";
import { findStackLease } from "#registry";
import { upStack } from "#stack";
import { devStack, restartStack, startStack, stopStack } from "#supervisor";
import { attachStack, tailStack } from "#tail";
import { StackConfigurationError, type StackRuntime } from "#types";

const commandHelp = `Usage: pnpm stack <command>

Core commands:
  start [--profile name]          Ensure a detached stack is healthy
  status [--json]                 Show stack health, state, and URLs
  sync [--dry-run] [--json]       Synchronize database inputs with Zero stopped
  reset [--snapshot name|path]    Destroy and recreate this stack
  destroy                         Destroy this stack
  destroy --all [--dry-run] [--json]
                                  Destroy every stack or preview the targets

Tasks and diagnostics:
  exec -- <command>               Run a command with stack environment
  e2e [playwright args]           Run isolated Playwright infrastructure
  tail [--lines n|--all]          Print bounded watcher output; --follow keeps streaming
  logs [compose log args]         Stream this stack's container logs
  urls [--json]                   Show browser and local service endpoints

Advanced commands:
  restart [--profile name]        Restart watchers without destroying stack data
  up [--snapshot name|path]       Provision infrastructure without watchers
  dev [--profile name]            Run the prepared stack in the foreground
  attach                          Attach to this stack's tmux session
  gc [--dry-run] [--json]         Destroy proven stale resources or preview the targets
  tunnel api --provider ngrok     Expose inbound API webhooks`;

const lifecycleCommands = new Set(["attach", "dev", "reset", "restart", "start", "tail", "up"]);
const inspectionCommands = new Set(["logs", "status", "urls"]);
const taskCommands = new Set([
  "destroy",
  "e2e",
  "e2e-build",
  "e2e-services",
  "exec",
  "gc",
  "sync",
  "tunnel",
]);

const parseProfiles = (args: ReadonlyArray<string>) =>
  args.flatMap((arg, index) => {
    if (arg.startsWith("--profile=")) return [arg.slice("--profile=".length)];
    if (arg === "--profile") return args[index + 1] ? [args[index + 1]] : [];
    return [];
  });

const optionValue = (args: ReadonlyArray<string>, option: string) => {
  const inline = args.find((arg) => arg.startsWith(`${option}=`));
  if (inline) return inline.slice(option.length + 1);
  const index = args.indexOf(option);
  return index >= 0 ? args[index + 1] : undefined;
};

const snapshotOption = (args: ReadonlyArray<string>) => {
  const requested = args.some((arg) => arg === "--snapshot" || arg.startsWith("--snapshot="));
  const value = optionValue(args, "--snapshot");
  if (!requested || (value && !value.startsWith("-"))) return Effect.succeed(value);

  return Effect.fail(
    new StackConfigurationError({
      message: "--snapshot requires a snapshot name or directory path",
    }),
  );
};

const unsupportedOption = (args: ReadonlyArray<string>, supported: ReadonlyArray<string>) =>
  args.find((arg) => arg.startsWith("-") && !supported.includes(arg));

const showStatus = Effect.fn("devStack.showStatus")(function* (
  runtime: StackRuntime,
  json: boolean,
) {
  const lease = yield* findStackLease(runtime.stateDirectory, runtime.cwd);
  if (!lease) {
    return yield* printValue(
      json ? { status: "not-running" } : "No stack allocated for this worktree",
      json,
    );
  }
  return yield* printStackStatus(lease, yield* inspectStackHealth(runtime, lease), json);
});

const showUrls = Effect.fn("devStack.showUrls")(function* (runtime: StackRuntime, json: boolean) {
  const lease = yield* findStackLease(runtime.stateDirectory, runtime.cwd);
  if (!lease) {
    return yield* new StackConfigurationError({
      message: "No stack is allocated for this worktree. Run pnpm stack up first.",
    });
  }
  return yield* printUrls(lease, json);
});

const runLifecycleCommand = Effect.fn("devStack.runLifecycleCommand")(function* (
  runtime: StackRuntime,
  command: string,
  args: ReadonlyArray<string>,
  json: boolean,
) {
  const snapshot = yield* snapshotOption(args);

  if (command === "up") {
    const { lease } = yield* upStack(runtime, { snapshot });
    return yield* printLease(lease, json);
  }
  if (command === "start") {
    const lease = yield* startStack(runtime, parseProfiles(args));
    return yield* printLease(lease, json, true);
  }
  if (command === "restart") {
    const lease = yield* restartStack(runtime, parseProfiles(args));
    return yield* printLease(lease, json, true);
  }
  if (command === "dev") return yield* devStack(runtime, parseProfiles(args));
  if (command === "tail") {
    const requestedLines = optionValue(args, "--lines");
    const lines = requestedLines === undefined ? 500 : Number(requestedLines);
    if (!Number.isInteger(lines) || lines < 1) {
      return yield* new StackConfigurationError({ message: "--lines must be a positive integer" });
    }
    return yield* tailStack(runtime, {
      all: args.includes("--all"),
      follow: args.includes("--follow") || args.includes("-f"),
      lines,
    });
  }
  if (command === "attach") return yield* attachStack(runtime);
  if (command === "reset") {
    yield* stopStack(runtime, { retainLease: true });
    const { lease } = yield* upStack(runtime, { recreate: true, snapshot });
    return yield* printLease(lease, json);
  }
  return undefined;
});

const runInspectionCommand = Effect.fn("devStack.runInspectionCommand")(function* (
  runtime: StackRuntime,
  command: string,
  args: ReadonlyArray<string>,
  json: boolean,
) {
  if (command === "status") return yield* showStatus(runtime, json);
  if (command === "urls") return yield* showUrls(runtime, json);
  if (command === "logs") {
    const logArgs = args.filter((arg) => arg !== "--json");
    if (!json) return yield* stackLogs(runtime, logArgs);
    const output = yield* stackLogsJson(runtime, logArgs);
    return yield* printValue(output, true);
  }
  return undefined;
});

const runSyncCommand = Effect.fn("devStack.runSyncCommand")(function* (
  runtime: StackRuntime,
  args: ReadonlyArray<string>,
  json: boolean,
) {
  const unsupported = unsupportedOption(args, ["--dry-run", "--json"]);
  if (unsupported) {
    return yield* new StackConfigurationError({
      message: `Unsupported sync option: ${unsupported}`,
    });
  }
  return yield* syncDatabase(runtime, { dryRun: args.includes("--dry-run"), json });
});

const runDestroyCommand = Effect.fn("devStack.runDestroyCommand")(function* (
  runtime: StackRuntime,
  args: ReadonlyArray<string>,
  json: boolean,
) {
  const all = args.includes("--all");
  const supported = all ? ["--all", "--dry-run", "--json"] : ["--json"];
  const unsupported = unsupportedOption(args, supported);
  if (unsupported) {
    return yield* new StackConfigurationError({
      message: `Unsupported destroy option: ${unsupported}`,
    });
  }
  if (all) {
    return yield* destroyAllStacks(runtime, { dryRun: args.includes("--dry-run"), json });
  }
  return yield* stopStack(runtime);
});

const runTaskCommand = Effect.fn("devStack.runTaskCommand")(function* (
  runtime: StackRuntime,
  command: string,
  args: ReadonlyArray<string>,
  json: boolean,
) {
  if (command === "exec") {
    const separator = args.indexOf("--");
    return yield* execInStack(runtime, separator >= 0 ? args.slice(separator + 1) : args);
  }
  if (command === "e2e") return yield* runE2e(runtime, args);
  if (command === "e2e-build") return yield* e2eBuild(runtime);
  if (command === "e2e-services") return yield* e2eServices(runtime);
  if (command === "gc") {
    const unsupported = unsupportedOption(args, ["--dry-run", "--json"]);
    if (unsupported) {
      return yield* new StackConfigurationError({
        message: `Unsupported gc option: ${unsupported}`,
      });
    }
    return yield* runGarbageCollection(runtime, { dryRun: args.includes("--dry-run"), json });
  }
  if (command === "sync") return yield* runSyncCommand(runtime, args, json);
  if (command === "destroy") return yield* runDestroyCommand(runtime, args, json);
  if (command === "tunnel") {
    if (args[0] !== "api") {
      return yield* new StackConfigurationError({
        message: "Only the api service can be tunneled",
      });
    }
    return yield* tunnelStack(runtime, optionValue(args, "--provider") ?? "ngrok");
  }
  return undefined;
});

export const runStackCli = Effect.fn("devStack.runStackCli")(function* (
  runtime: StackRuntime,
  argv: ReadonlyArray<string>,
) {
  const [command, ...args] = argv;
  const json = args.includes("--json");
  if (!command || command === "help" || command === "--help") {
    return yield* Console.log(commandHelp);
  }

  if (lifecycleCommands.has(command)) {
    return yield* runLifecycleCommand(runtime, command, args, json);
  }
  if (inspectionCommands.has(command)) {
    return yield* runInspectionCommand(runtime, command, args, json);
  }
  if (taskCommands.has(command)) return yield* runTaskCommand(runtime, command, args, json);

  return yield* new StackConfigurationError({ message: `Unknown stack command: ${command}` });
});
