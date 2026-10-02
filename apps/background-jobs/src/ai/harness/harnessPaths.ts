import type { HarnessKind } from "@reintersect/effect/ai/harness";

export const HARNESS_ROOT = "/reintersect/.reintersect-harness";
export const HARNESS_SESSION_MARKER = ".reintersect-session";

interface HarnessKindPaths {
  readonly configDirectory: string;
  readonly configVariable: "CLAUDE_CONFIG_DIR" | "CODEX_HOME";
  readonly backupPaths: ReadonlyArray<string>;
  readonly markerPath: string;
}

export const HARNESS_PATHS = {
  claudeCode: {
    configDirectory: `${HARNESS_ROOT}/claudeCode`,
    configVariable: "CLAUDE_CONFIG_DIR",
    backupPaths: ["claudeCode/projects", "claudeCode/todos", "claudeCode/tasks"],
    markerPath: `${HARNESS_ROOT}/claudeCode/${HARNESS_SESSION_MARKER}`,
  },
  codex: {
    configDirectory: `${HARNESS_ROOT}/codex`,
    configVariable: "CODEX_HOME",
    backupPaths: ["codex/sessions"],
    markerPath: `${HARNESS_ROOT}/codex/${HARNESS_SESSION_MARKER}`,
  },
} as const satisfies Record<HarnessKind, HarnessKindPaths>;
