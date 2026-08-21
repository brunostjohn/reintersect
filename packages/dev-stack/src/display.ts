import type { StackHealth } from "#health";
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
      "  attach       pnpm stack attach",
      "  watcher logs pnpm stack tail",
      "  containers   pnpm stack logs -f",
    );
    if (summary.runtime.status === "exited") {
      lines.push(
        "Last watcher exit",
        `  code         ${summary.runtime.exitCode ?? "unknown"}`,
        `  boundary     ${summary.runtime.failureBoundary ?? "unknown"}`,
      );
    }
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

export const printStackStatus = Effect.fn("devStack.printStackStatus")(
  (lease: StackLease, health: StackHealth, json: boolean) =>
    printValue(
      json
        ? { ...stackSummary(lease), health }
        : [
            stackText(lease, false),
            "Health",
            `  watcher      ${health.watcher}`,
            `  listeners    ${
              health.hostServices.healthy
                ? "healthy"
                : `missing: ${health.hostServices.missing.map((service) => service.name).join(", ")}`
            }`,
            `  infrastructure ${health.infrastructure}`,
            `  checkout     ${health.checkout}`,
            `  e2e          ${health.e2e.status}`,
            `  watcher log  ${health.logPath}`,
          ].join("\n"),
      json,
    ),
);

interface GarbageCollectionReport {
  readonly apply: boolean;
  readonly failures: ReadonlyArray<{ readonly message: string; readonly target: string }>;
  readonly json: boolean;
  readonly litter: ReadonlyArray<string>;
  readonly orphans: ReadonlyArray<string>;
  readonly stale: ReadonlyArray<StackLease>;
}

const reportSection = (title: string, entries: ReadonlyArray<string>) =>
  entries.length === 0 ? [] : [title, ...entries.map((entry) => `  ${entry}`)];

export const garbageCollectionOutput = ({
  apply,
  failures,
  json,
  litter,
  orphans,
  stale,
}: GarbageCollectionReport) => {
  if (json) {
    return {
      applied: apply,
      failures,
      litter,
      orphans,
      stale: stale.map(stackSummary),
    };
  }

  const lines = [
    ...reportSection(
      `${apply ? "Destroyed" : "Stale"} stacks:`,
      stale.map((lease) => `${lease.slug} ${lease.worktreePath}`),
    ),
    ...reportSection(`${apply ? "Swept" : "Sweepable"} state files:`, litter),
    ...reportSection(`${apply ? "Removed" : "Orphan"} compose projects:`, orphans),
    ...reportSection(
      "Failed:",
      failures.map((failure) => `${failure.target}: ${failure.message}`),
    ),
  ];
  return lines.length === 0 ? "Nothing to garbage collect" : lines.join("\n");
};
