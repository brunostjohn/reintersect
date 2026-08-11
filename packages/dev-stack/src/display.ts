import type { StackLease } from "#types";
import { Console, Effect } from "effect";
import { stackEndpoints, stackSummary } from "#output";

export const printValue = Effect.fn("devStack.printValue")((value: unknown, json: boolean) =>
  Console.log(json ? JSON.stringify(value) : value),
);

const endpointLines = (endpoints: Record<string, string | null>) =>
  Object.entries(endpoints)
    .filter((entry): entry is [string, string] => entry[1] !== null)
    .map(([name, endpoint]) => `  ${name.padEnd(12)} ${endpoint}`);

const stackText = (lease: StackLease, includeCommands: boolean) => {
  const summary = stackSummary(lease);
  const endpoints = stackEndpoints(lease);
  const lines = [
    `${lease.slug} [${summary.status}]`,
    "Browser",
    ...endpointLines(endpoints.browser),
    "Local",
    ...endpointLines(endpoints.local),
  ];

  if (summary.runtime?.profiles.includes("desktop")) {
    lines.push("Processes", "  desktop      launched in the dev watcher");
  }
  if (summary.runtime?.mode === "tmux") {
    lines.push(
      "Tmux",
      `  session      ${summary.runtime.sessionName}`,
      `  attach       tmux attach-session -t ${summary.runtime.sessionName}`,
      "  watcher logs pnpm stack tail",
      "  containers   pnpm stack logs -f",
    );
  } else if (includeCommands) {
    lines.push("Logs", "  containers   pnpm stack logs -f");
  }

  return lines.join("\n");
};

export const printLease = Effect.fn("devStack.printLease")(
  (lease: StackLease, json: boolean, includeCommands = false) =>
    printValue(json ? stackSummary(lease) : stackText(lease, includeCommands), json),
);

export const printUrls = Effect.fn("devStack.printUrls")((lease: StackLease, json: boolean) =>
  printValue(json ? stackEndpoints(lease) : stackText(lease, false), json),
);

export const garbageCollectionOutput = (
  apply: boolean,
  json: boolean,
  stale: ReadonlyArray<StackLease>,
) => {
  if (json) return { applied: apply, stale: stale.map(stackSummary) };
  if (stale.length === 0) return "No stale stacks";
  return `${apply ? "Destroyed" : "Stale"} stacks:\n${stale.map((lease) => `  ${lease.slug} ${lease.worktreePath}`).join("\n")}`;
};
