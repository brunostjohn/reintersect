import { Console, Effect } from "effect";
import { garbageCollectionOutput, printLease, printUrls, printValue } from "#display";
import { e2eServices, runE2e } from "#e2e";
import {
  destroyLease,
  execInStack,
  stackLogs,
  stackLogsJson,
  staleLeases,
  tunnelStack,
} from "#operations";
import { findStackLease, listStackLeases } from "#registry";
import { upStack } from "#stack";
import { devStack, startStack, stopStack } from "#supervisor";
import { attachStack, tailStack } from "#tail";
import { StackConfigurationError, type StackRuntime } from "#types";

const commandHelp = `Usage: pnpm stack <command>

Commands:
  start [--profile name]       Provision and launch a detached tmux stack
  up                           Provision an isolated stack
  dev [--profile name]         Run the prepared stack in the foreground
  tail [--follow]              Print the full watcher log; --follow keeps streaming
  attach                       Attach to this stack's tmux session
  stop                         Destroy this worktree's stack
  reset                        Destroy and recreate this stack
  exec -- <command>            Run a command with stack environment
  status [--json]              Show this worktree's stack
  urls [--json]                Show browser and local service endpoints
  logs [compose log args]      Stream this stack's container logs
  e2e [playwright args]        Run isolated Playwright infrastructure
  e2e-services                 Run Playwright-managed services
  tunnel api --provider ngrok  Expose inbound API webhooks
  gc [--apply] [--json]        Find or destroy stale worktree stacks`;

const lifecycleCommands = new Set(["attach", "dev", "reset", "start", "stop", "tail", "up"]);
const inspectionCommands = new Set(["logs", "status", "urls"]);
const taskCommands = new Set(["e2e", "e2e-services", "exec", "gc", "tunnel"]);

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

const showStatus = Effect.fn("devStack.showStatus")(function* (
  runtime: StackRuntime,
  json: boolean,
) {
  const lease = yield* findStackLease(runtime.stateDirectory, runtime.cwd);
  return yield* lease
    ? printLease(lease, json)
    : printValue(json ? { status: "not-running" } : "No stack allocated for this worktree", json);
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

const garbageCollect = Effect.fn("devStack.garbageCollect")(function* (
  runtime: StackRuntime,
  apply: boolean,
  json: boolean,
) {
  const leases = yield* listStackLeases(runtime.stateDirectory);
  const stale = yield* staleLeases(leases);

  if (apply) {
    yield* Effect.forEach(stale, (lease) => destroyLease(runtime, lease), { discard: true });
  }

  yield* printValue(garbageCollectionOutput(apply, json, stale), json);
});

const runLifecycleCommand = Effect.fn("devStack.runLifecycleCommand")(function* (
  runtime: StackRuntime,
  command: string,
  args: ReadonlyArray<string>,
  json: boolean,
) {
  if (command === "up") {
    const { lease } = yield* upStack(runtime);
    return yield* printLease(lease, json);
  }
  if (command === "start") {
    const lease = yield* startStack(runtime, parseProfiles(args));
    return yield* printLease(lease, json, true);
  }
  if (command === "dev") return yield* devStack(runtime, parseProfiles(args));
  if (command === "tail") {
    return yield* tailStack(runtime, args.includes("--follow") || args.includes("-f"));
  }
  if (command === "attach") return yield* attachStack(runtime);
  if (command === "stop") return yield* stopStack(runtime);
  if (command === "reset") {
    yield* stopStack(runtime, { retainLease: true });
    const { lease } = yield* upStack(runtime);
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
  if (command === "e2e-services") return yield* e2eServices(runtime);
  if (command === "gc") {
    return yield* garbageCollect(runtime, args.includes("--apply"), json);
  }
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
