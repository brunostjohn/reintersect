import type { CodingToolName, CodingToolPart } from "./codingActivity";
import { encodeRepositorySetupProgress } from "@reintersect/effect/schema";

export const LIVE_SETUP_CONVERSATION_IDS = {
  running: "conversation-setup-running",
  failed: "conversation-setup-failed",
} as const;

const LIVE_SETUP_TASK_ID = "task-setup-live";

const LIVE_SETUP_STARTED_AT = Date.now() - 41_900;

interface ToolPartOptions {
  name: CodingToolName;
  state?: CodingToolPart["state"];
  input?: unknown;
  output?: unknown;
  errorText?: string;
  preliminary?: boolean;
}

export interface CodingShowcaseItem {
  label: string;
  note?: string;
  part: CodingToolPart;
}

export interface CodingShowcaseGroup {
  title: string;
  description: string;
  items: ReadonlyArray<CodingShowcaseItem>;
}

const toolPart = ({
  name,
  state = "output-available",
  input,
  output,
  errorText,
  preliminary,
}: ToolPartOptions): CodingToolPart => ({
  type: `tool-${name}`,
  state,
  toolCallId: `showcase-${name}-${state}${preliminary ? "-preliminary" : ""}`,
  ...(input === undefined ? {} : { input }),
  ...(output === undefined ? {} : { output }),
  ...(errorText === undefined ? {} : { errorText }),
  ...(preliminary === undefined ? {} : { preliminary }),
});

const actionableError = (error: Record<string, unknown>) => JSON.stringify({ error });

const commandSeconds = { completed: 18, failed: 7, cancelled: 41, timedOut: 120, lost: 3 };

const completedCommand = (status: "completed" | "failed" | "cancelled" | "timedOut" | "lost") => ({
  commandId: `showcase-command-${status}`,
  command: "pnpm --filter @reintersect/dashboard test",
  cwd: "/reintersect/sandbox/repositories/reintersect",
  status,
  startedAt: "2026-08-29T18:00:00.000Z",
  finishedAt: new Date(Date.UTC(2026, 7, 29, 18, 0, commandSeconds[status])).toISOString(),
  exitCode: { completed: 0, failed: 1, cancelled: undefined, timedOut: undefined, lost: undefined }[
    status
  ],
  outputChunks: [
    { cursor: 21, stream: "Stdout", content: "\u001b[1m RUN \u001b[0m dashboard\n" },
    { cursor: 48, stream: "Stderr", content: "\u001b[33mwarning\u001b[0m slow test\n" },
    {
      cursor: 85,
      stream: "Stdout",
      content: status === "completed" ? "12 tests passed\n" : "1 test failed\n",
    },
  ],
  modelOutputTruncated: status === "failed",
});

const editPatch = [
  "diff --git a/src/routes/+page.svelte b/src/routes/+page.svelte",
  "--- a/src/routes/+page.svelte",
  "+++ b/src/routes/+page.svelte",
  "@@ -1,5 +1,7 @@",
  ' <script lang="ts">',
  '-  const title = "Dashboard";',
  '+  const title = "Agent workspace";',
  '+  const subtitle = "Ready to build";',
  " </script>",
  "+",
  "+<p>{subtitle}</p>",
].join("\n");

const configPatch = [
  "diff --git a/reintersect.toml b/reintersect.toml",
  "new file mode 100644",
  "--- /dev/null",
  "+++ b/reintersect.toml",
  "@@ -0,0 +1,8 @@",
  "+version = 1",
  "+",
  "+[toolchain]",
  '+tools = ["node", "pnpm"]',
  "+",
  "+[workspace]",
  '+init = ["pnpm install --frozen-lockfile"]',
  "+timeout_seconds = 900",
].join("\n");

const renamePatch = [
  "diff --git a/src/agent.ts b/src/codingAgent.ts",
  "similarity index 100%",
  "rename from src/agent.ts",
  "rename to src/codingAgent.ts",
].join("\n");

const editedPageChange = {
  path: "src/routes/+page.svelte",
  status: "modified",
  patch: editPatch,
  binary: false,
  additions: 3,
  deletions: 1,
};

const editedPageOutput = {
  summary: "Edited +page.svelte",
  changes: [editedPageChange],
};

const installLog = Array.from(
  { length: 400 },
  (_, index) =>
    `Progress: resolved ${index * 13}, reused ${index * 12}, downloaded ${index}, added ${index * 13}`,
).join("\n");

const toolVersionChecks = [
  { command: "command -v 'node' >/dev/null && node --version", output: "v22.20.0\n" },
  { command: "command -v 'pnpm' >/dev/null && pnpm --version", output: "11.15.1\n" },
];

const setupSteps = [
  { command: "corepack enable", output: "" },
  {
    command: "pnpm install --frozen-lockfile",
    output: `Scope: all 35 workspace projects\nLockfile is up to date, resolution step is skipped\nPackages: +5100\n${installLog}\nDone in 52.7s\n`,
  },
  {
    command: "docker pull postgres:17-alpine",
    output:
      "17-alpine: Pulling from library/postgres\nStatus: Image is up to date for postgres:17-alpine\n",
  },
  {
    command: "docker pull redis:8-alpine",
    output:
      "8-alpine: Pulling from library/redis\nStatus: Image is up to date for redis:8-alpine\n",
  },
  {
    command: "pnpm --filter @reintersect/database db:generate",
    output: "✔ Generated Prisma Client (v6.9.0) to ./generated in 1.42s\n",
  },
  {
    command: "pnpm --filter @reintersect/zero codegen",
    output: "Wrote packages/zero/src/schema.generated.ts (214 tables)\n",
  },
  {
    command: "pnpm --filter @reintersect/dashboard sync",
    output: "svelte-kit sync\n",
  },
  {
    command: "pnpm --filter @reintersect/effect build",
    output: "tsdown: 48 modules transformed\ndist/index.js 812.44 kB\nBuilt in 3.1s\n",
  },
  {
    command: "pnpm turbo run typecheck --filter=...[HEAD~1]",
    output:
      "• Packages in scope: 12\n• Running typecheck in 12 packages\n Tasks: 12 successful, 12 total\n",
  },
  {
    command: "pnpm --filter @reintersect/dashboard test -- --run",
    output: " Test Files  188 passed (188)\n      Tests  1904 passed (1904)\n   Duration  61.20s\n",
  },
  ...toolVersionChecks,
];

const openedRepositoryOutput = {
  repositoryId: "repo-1",
  fullName: "reintersect/reintersect",
  defaultBranch: "dev",
  branch: "reintersect/coding-ui-showcase",
  workDir: "/reintersect/sandbox/repositories/reintersect",
  setup: {
    taskId: "task-setup-inline",
    state: "completed",
    durationMilliseconds: 136_200,
    steps: setupSteps,
    warnings: ["The saved cache couldn't be restored, so setup ran without it."],
  },
};

const settingUpRepositoryOutput = {
  ...openedRepositoryOutput,
  setup: {
    taskId: "task-setup-inline",
    state: "running",
    durationMilliseconds: 41_900,
    steps: setupSteps.slice(0, 3),
    warnings: [],
  },
};

const versionChecksOnlyRepositoryOutput = {
  ...openedRepositoryOutput,
  setup: {
    taskId: "task-setup-inline",
    state: "completed",
    durationMilliseconds: 8600,
    steps: toolVersionChecks,
    warnings: [],
  },
};

const failedToolCheckRepositoryOutput = {
  ...openedRepositoryOutput,
  setup: {
    taskId: "task-setup-inline",
    state: "running",
    durationMilliseconds: 74_300,
    steps: [
      ...setupSteps.slice(0, 2),
      {
        command: "command -v 'bun' >/dev/null && bun --version",
        output: "bun: command not found\n",
        state: "failed",
      },
    ],
    warnings: [],
  },
};

const asyncSetupRepositoryOutput = {
  ...openedRepositoryOutput,
  setup: {
    taskId: "task-setup-async",
    state: "running",
    durationMilliseconds: 1400,
    steps: [{ command: "corepack enable", output: "", state: "running" }],
    warnings: [],
  },
};

const liveSetupRepositoryOutput = {
  ...openedRepositoryOutput,
  setup: {
    taskId: LIVE_SETUP_TASK_ID,
    state: "running",
    durationMilliseconds: 0,
    steps: [],
    warnings: [],
  },
};

export const liveSetupPart = toolPart({
  name: "OpenRepository",
  output: liveSetupRepositoryOutput,
});

export const liveSetupTasks = {
  [LIVE_SETUP_CONVERSATION_IDS.running]: [
    {
      id: LIVE_SETUP_TASK_ID,
      state: "Running",
      startedAt: LIVE_SETUP_STARTED_AT,
      summary: encodeRepositorySetupProgress({
        durationMilliseconds: 41_900,
        steps: [
          { command: "corepack enable", state: "completed", durationMilliseconds: 1100 },
          {
            command: "pnpm install --frozen-lockfile",
            state: "completed",
            durationMilliseconds: 33_400,
          },
          { command: "docker pull postgres:17-alpine", state: "running" },
        ],
      }),
    },
  ],
  [LIVE_SETUP_CONVERSATION_IDS.failed]: [
    {
      id: LIVE_SETUP_TASK_ID,
      state: "Failed",
      startedAt: LIVE_SETUP_STARTED_AT,
      finishedAt: LIVE_SETUP_STARTED_AT + 74_300,
      summary:
        'Setup failed at step "pnpm install --frozen-lockfile". Last output:\n' +
        ' ERR_PNPM_OUTDATED_LOCKFILE  Cannot install with "frozen-lockfile" because pnpm-lock.yaml is not up to date with package.json\n',
    },
  ],
} as const;

const publishedPreviewsOutput = {
  previews: [{ previewId: "preview-dashboard" }, { previewId: "preview-storybook" }],
};

const capturedScreenshotOutput = {
  files: [
    {
      name: "agents-empty-state",
      attachmentId: "screenshot-1",
      fileName: "agents-empty-state.png",
      mimeType: "image/png",
      fileSize: 184_320,
    },
  ],
};

const PREVIEW_URL = "http://127.0.0.1:5173/agents";

const browserActionOutput = (url: string, title: string) => ({
  url,
  title,
  snapshot: '- heading "Agents" [level=1] [ref=e2]\n- button "New agent" [ref=e7]',
  snapshotKind: "incremental",
  truncated: false,
  newConsoleMessages: [],
});

const signInInput = { ref: "e12", element: "Sign in button" };

const staleRefError = actionableError({
  code: "BROWSER_FAILED",
  message: "Ref e12 is not in the current page snapshot.",
  context: "locator.click: Timeout 5000ms exceeded waiting for aria-ref=e12",
  suggestedRecovery: "Take a new BrowserSnapshot and retry with a ref from it.",
});

const settledTasksOutput = {
  tasks: [
    {
      taskId: "task-setup-async",
      kind: "repositorySetup",
      description: "Set up reintersect/reintersect",
      state: "completed",
      summary: "Setup finished after 10 steps.",
      repositoryId: "repo-1",
      startedAt: "2026-08-29T18:00:00.000Z",
      finishedAt: "2026-08-29T18:02:16.000Z",
    },
    {
      taskId: "task-command-dev",
      kind: "command",
      description: "pnpm --filter @reintersect/dashboard test",
      state: "completed",
      summary: "Exited with code 0.",
      commandId: "showcase-command-completed",
      startedAt: "2026-08-29T18:00:04.000Z",
      finishedAt: "2026-08-29T18:00:22.000Z",
    },
  ],
  allDone: true,
};

const commitFiles = [
  {
    path: "src/lib/components/agents/parts/CommitCard.svelte",
    status: "created",
    additions: 118,
    deletions: 0,
    binary: false,
  },
  {
    path: "src/lib/components/agents/parts/CodingToolActivity.svelte",
    status: "modified",
    additions: 64,
    deletions: 4,
    binary: false,
  },
  {
    path: "src/lib/components/agents/parts/commitStub.ts",
    status: "deleted",
    additions: 0,
    deletions: 8,
    binary: false,
  },
  {
    path: "src/lib/components/agents/parts/codingShowcaseFixtures.ts",
    previousPath: "src/lib/components/agents/parts/showcaseFixtures.ts",
    status: "renamed",
    additions: 36,
    deletions: 0,
    binary: false,
  },
  {
    path: "static/agents/commit-card.png",
    status: "created",
    additions: 0,
    deletions: 0,
    binary: true,
  },
];

const commitOutput = {
  repository: "reintersect/reintersect",
  sha: "d3aeaef8d0c414b8fd6f0b3a629702d3446997fd",
  message: "feat(dashboard): add coding UI showcase",
  filesChanged: commitFiles.length,
  additions: 218,
  deletions: 12,
  author: { name: "Reintersect Agent", email: "agent@reintersect.com" },
  committedAt: new Date(Date.now() - 4 * 60_000).toISOString(),
  files: commitFiles,
  filesTruncated: false,
};

const draftPullRequestOutput = {
  repository: "reintersect/reintersect",
  number: 1427,
  title: "Add coding UI showcase",
  url: "https://github.com/reintersect/reintersect/pull/1427",
  draft: true,
  branch: "reintersect/coding-ui-showcase",
  status: "created",
};

const updatedPullRequestOutput = { ...draftPullRequestOutput, status: "updated" };

export const standaloneDiff = editPatch;
export const standaloneTerminalOutput = [
  "\u001b[1m$ pnpm test\u001b[0m",
  "",
  "\u001b[36m RUN \u001b[0m v4.1.0",
  "\u001b[32m ✓\u001b[0m codingActivity.test.ts (18 tests)",
  "\u001b[32m ✓\u001b[0m CodingToolActivity.svelte.test.ts (12 tests)",
  "",
  "\u001b[32mTest Files  2 passed\u001b[0m",
].join("\n");

export const commandControlsPart = toolPart({
  name: "StartCommand",
  output: {
    commandId: "showcase-command-controls",
    command: "pnpm --filter @reintersect/dashboard dev",
    cwd: "/reintersect/sandbox/repositories/reintersect",
    status: "running",
    startedAt: new Date(Date.now() - 42_000).toISOString(),
    output: "Server starting…\nLocal: http://localhost:5173/\n",
    outputTruncated: false,
  },
});

export const codingShowcaseGroups: ReadonlyArray<CodingShowcaseGroup> = [
  {
    title: "Files and search",
    description:
      "The lightweight activity rows and their in-flight, settled, failed, and denied copy.",
    items: [
      {
        label: "Listing",
        part: toolPart({ name: "ListFiles", state: "input-available", input: { path: "src" } }),
      },
      {
        label: "Listed",
        part: toolPart({ name: "ListFiles", input: { path: "src" }, output: { paths: [] } }),
      },
      {
        label: "Reading",
        part: toolPart({
          name: "ReadFile",
          state: "input-streaming",
          input: { path: "package.json" },
        }),
      },
      {
        label: "Approval requested",
        part: toolPart({
          name: "ReadFile",
          state: "approval-requested",
          input: { path: ".env.example" },
        }),
      },
      {
        label: "Approval responded",
        part: toolPart({
          name: "ReadFile",
          state: "approval-responded",
          input: { path: ".env.example" },
        }),
      },
      {
        label: "Read",
        part: toolPart({
          name: "ReadFile",
          input: { path: "package.json" },
          output: { content: "{}" },
        }),
      },
      {
        label: "Searching",
        part: toolPart({
          name: "SearchFiles",
          state: "input-available",
          input: { query: "Agent" },
        }),
      },
      {
        label: "Searched",
        part: toolPart({ name: "SearchFiles", input: { query: "Agent" }, output: { matches: [] } }),
      },
      {
        label: "Failed",
        note: "Plain errorText without a structured payload",
        part: toolPart({ name: "ReadFile", state: "output-error", errorText: "File not found" }),
      },
      {
        label: "Declined",
        part: toolPart({ name: "SearchFiles", state: "output-denied" }),
      },
      {
        label: "Git status",
        part: toolPart({ name: "GitStatus", output: { clean: false } }),
      },
      {
        label: "Git diff running",
        part: toolPart({ name: "GitDiff", state: "input-available" }),
      },
      {
        label: "Git diff settled",
        part: toolPart({ name: "GitDiff", input: { path: "src" }, output: { diff: editPatch } }),
      },
    ],
  },
  {
    title: "File changes",
    description: "Expandable Pierre diffs, line counts, multi-file edits, and binary changes.",
    items: [
      {
        label: "Edited",
        part: toolPart({
          name: "EditFile",
          input: { path: "src/routes/+page.svelte" },
          output: editedPageOutput,
        }),
      },
      {
        label: "Created",
        part: toolPart({
          name: "CreateFile",
          input: { path: "reintersect.toml" },
          output: {
            summary: "Created reintersect.toml",
            changes: [
              {
                path: "reintersect.toml",
                status: "created",
                patch: configPatch,
                binary: false,
                additions: 8,
                deletions: 0,
              },
            ],
          },
        }),
      },
      {
        label: "Deleted",
        part: toolPart({
          name: "DeleteFile",
          input: { path: "src/legacy.ts" },
          output: {
            summary: "Deleted legacy.ts",
            changes: [
              {
                path: "src/legacy.ts",
                status: "deleted",
                patch:
                  "diff --git a/src/legacy.ts b/src/legacy.ts\n--- a/src/legacy.ts\n+++ /dev/null\n@@ -1 +0,0 @@\n-export const legacy = true;",
                binary: false,
                additions: 0,
                deletions: 1,
              },
            ],
          },
        }),
      },
      {
        label: "Binary",
        part: toolPart({
          name: "EditFile",
          output: {
            summary: "Updated hero.png",
            changes: [
              {
                path: "static/hero.png",
                status: "modified",
                patch: "",
                binary: true,
                additions: 0,
                deletions: 0,
              },
            ],
          },
        }),
      },
      {
        label: "Renamed",
        part: toolPart({
          name: "EditFile",
          output: {
            summary: "Renamed agent.ts to codingAgent.ts",
            changes: [
              {
                path: "src/codingAgent.ts",
                previousPath: "src/agent.ts",
                status: "renamed",
                patch: renamePatch,
                binary: false,
                additions: 0,
                deletions: 0,
              },
            ],
          },
        }),
      },
      {
        label: "Multiple files",
        note: "One part fanning out into a step per change",
        part: toolPart({
          name: "EditFile",
          output: {
            summary: "Edited three files",
            changes: [
              editedPageChange,
              {
                path: "reintersect.toml",
                status: "created",
                patch: configPatch,
                binary: false,
                additions: 8,
                deletions: 0,
              },
              {
                path: "src/codingAgent.ts",
                previousPath: "src/agent.ts",
                status: "renamed",
                patch: renamePatch,
                binary: false,
                additions: 0,
                deletions: 0,
              },
            ],
          },
        }),
      },
      {
        label: "Streaming edit",
        note: "Falls back to the plain activity row until output arrives",
        part: toolPart({
          name: "EditFile",
          state: "input-streaming",
          input: { path: "src/routes/+page.svelte" },
        }),
      },
    ],
  },
  {
    title: "Commands",
    description:
      "Every terminal status and the background-task wait. Expand a row to inspect ANSI, interleaved output, and controls.",
    items: [
      {
        label: "Queued",
        part: toolPart({
          name: "RunCommand",
          output: {
            commandId: "showcase-command-queued",
            command: "pnpm install --frozen-lockfile",
            cwd: "/reintersect/sandbox/repositories/reintersect",
            status: "queued",
            startedAt: new Date().toISOString(),
            output: "",
            outputTruncated: false,
          },
        }),
      },
      {
        label: "Running",
        part: toolPart({
          name: "StartCommand",
          output: {
            commandId: "showcase-command-running",
            command: "pnpm --filter @reintersect/dashboard dev",
            cwd: "/reintersect/sandbox/repositories/reintersect",
            status: "running",
            startedAt: new Date(Date.now() - 12_000).toISOString(),
            output: "Server starting…\nLocal: http://localhost:5173/\n",
            outputTruncated: false,
          },
        }),
      },
      {
        label: "Completed",
        part: toolPart({ name: "RunCommand", output: completedCommand("completed") }),
      },
      {
        label: "Failed",
        part: toolPart({ name: "RunCommand", output: completedCommand("failed") }),
      },
      {
        label: "Timed out",
        part: toolPart({ name: "RunCommand", output: completedCommand("timedOut") }),
      },
      {
        label: "Cancelled",
        part: toolPart({ name: "RunCommand", output: completedCommand("cancelled") }),
      },
      {
        label: "Lost",
        part: toolPart({ name: "StartCommand", output: completedCommand("lost") }),
      },
      {
        label: "Code run",
        part: toolPart({
          name: "RunCode",
          output: {
            commandId: "showcase-command-runcode",
            command: "bun run scripts/report.ts",
            cwd: "/reintersect/sandbox/repositories/reintersect",
            status: "completed",
            startedAt: "2026-08-29T18:04:00.000Z",
            finishedAt: "2026-08-29T18:04:03.000Z",
            exitCode: 0,
            output: "Report written to out/report.json\n",
          },
        }),
      },
      {
        label: "Output limit",
        note: "Chunked log with the safety-limit bar",
        part: toolPart({
          name: "RunCommand",
          output: {
            commandId: "showcase-command-output-limit",
            command: "pnpm turbo run build",
            cwd: "/reintersect/sandbox/repositories/reintersect",
            status: "outputLimitExceeded",
            startedAt: "2026-08-29T18:00:00.000Z",
            finishedAt: "2026-08-29T18:03:11.000Z",
            outputChunks: [
              {
                cursor: 40,
                stream: "Stdout",
                content: "\u001b[35m@reintersect/zero\u001b[0m build\n",
              },
              {
                cursor: 96,
                stream: "Stdout",
                content: "\u001b[35m@reintersect/ui\u001b[0m build\n",
              },
              {
                cursor: 160,
                stream: "Stderr",
                content: "\u001b[33mwarning\u001b[0m 51,000 lines omitted\n",
              },
            ],
            totalBytes: 4_500_000,
            totalLines: 52_000,
            omittedBytes: 4_400_000,
            omittedLines: 51_000,
          },
        }),
      },
      {
        label: "Compacted log",
        note: "Head and tail preview with the middle omitted",
        part: toolPart({
          name: "RunCommand",
          output: {
            commandId: "showcase-command-compacted",
            command: "pnpm install",
            cwd: "/reintersect/sandbox/repositories/reintersect",
            status: "completed",
            startedAt: "2026-08-29T18:05:00.000Z",
            finishedAt: "2026-08-29T18:05:52.000Z",
            exitCode: 0,
            head: "Scope: all 35 workspace projects\nPackages: +5100",
            tail: "Done in 52.7s",
            omittedBytes: 240_000,
            omittedLines: 3100,
          },
        }),
      },
      {
        label: "Launch failure",
        part: toolPart({
          name: "RunCommand",
          state: "output-error",
          errorText: "Process could not start",
        }),
      },
      {
        label: "Launch timeout",
        part: toolPart({
          name: "RunCommand",
          state: "output-error",
          errorText: "Command timed out",
        }),
      },
      {
        label: "Background tasks",
        note: "AwaitTasks blocks until setup and background commands settle",
        part: toolPart({ name: "AwaitTasks", input: {}, output: settledTasksOutput }),
      },
    ],
  },
  {
    title: "Repository and delivery",
    description:
      "Clone/setup progress, cache warnings, previews, screenshots, commits, and task/configuration pull requests.",
    items: [
      {
        label: "Opening",
        part: toolPart({
          name: "OpenRepository",
          state: "input-available",
          input: { repository: "reintersect/reintersect" },
        }),
      },
      {
        label: "Setting up",
        note: "Preliminary output streams while setup steps run",
        part: toolPart({
          name: "OpenRepository",
          output: settingUpRepositoryOutput,
          preliminary: true,
        }),
      },
      {
        label: "Set up",
        note: "Ten of twelve steps; version checks hidden, terminals mount when a step opens",
        part: toolPart({ name: "OpenRepository", output: openedRepositoryOutput }),
      },
      {
        label: "Only version checks",
        note: "Every step is hidden, so the card keeps just the repository line",
        part: toolPart({ name: "OpenRepository", output: versionChecksOnlyRepositoryOutput }),
      },
      {
        label: "Tool check failed",
        note: "A failed version check stays visible",
        part: toolPart({
          name: "OpenRepository",
          output: failedToolCheckRepositoryOutput,
          preliminary: true,
        }),
      },
      {
        label: "Opened, setup still running",
        note: "Async setup settles the call; the live steps need the conversation, see its own story",
        part: toolPart({ name: "OpenRepository", output: asyncSetupRepositoryOutput }),
      },
      {
        label: "Previews",
        note: "One row for every published port",
        part: toolPart({ name: "StartPreview", input: {}, output: publishedPreviewsOutput }),
      },
      {
        label: "Commit",
        part: toolPart({ name: "CommitChanges", output: commitOutput }),
      },
      {
        label: "Draft PR",
        part: toolPart({ name: "SubmitDraftPullRequest", output: draftPullRequestOutput }),
      },
      {
        label: "Updating draft pull request",
        note: "Preliminary output names the existing pull request while commits publish",
        part: toolPart({
          name: "SubmitDraftPullRequest",
          output: updatedPullRequestOutput,
          preliminary: true,
        }),
      },
      {
        label: "Updated draft pull request",
        part: toolPart({ name: "SubmitDraftPullRequest", output: updatedPullRequestOutput }),
      },
      {
        label: "PR status",
        note: "Checks, reviews, and publication state for the draft",
        part: toolPart({
          name: "CheckPullRequest",
          input: { repositoryId: "1" },
          output: {
            repository: "reintersect/reintersect",
            number: 1427,
            title: "Add live command streaming",
            url: "https://github.com/reintersect/reintersect/pull/1427",
            state: "open",
            draft: true,
            branch: "reintersect/add-live-command-streaming",
            headSha: "5b8a03fd97e21c66",
            localHeadPublished: false,
            mergeable: true,
            mergeableState: "clean",
            checks: {
              available: true,
              total: 5,
              success: 3,
              failure: 1,
              pending: 1,
              failing: [
                {
                  name: "typecheck",
                  conclusion: "failure",
                  detailsUrl: "https://github.com/reintersect/reintersect/actions/runs/1",
                },
              ],
            },
            reviews: {
              approved: 1,
              changesRequested: 0,
              commented: 1,
              latest: [
                { author: "octocat", state: "APPROVED", submittedAt: "2026-08-29T18:20:00Z" },
              ],
            },
            reviewComments: { count: 3, truncated: false },
            updatedAt: "2026-08-29T18:20:00Z",
          },
        }),
      },
      {
        label: "Work status",
        part: toolPart({
          name: "GetWorkStatus",
          input: {},
          output: {
            repositories: [
              {
                repositoryId: "1",
                fullName: "reintersect/reintersect",
                branch: "reintersect/add-live-command-streaming",
                workDir: "/reintersect/sandbox/repositories/reintersect",
                dirtyFiles: 0,
                commitsAhead: 2,
                pullRequest: {
                  number: 1427,
                  url: "https://github.com/reintersect/reintersect/pull/1427",
                  state: "draft",
                },
                published: true,
              },
            ],
            commands: [],
            todos: [],
          },
        }),
      },
      {
        label: "Configuration PR",
        part: toolPart({
          name: "SubmitWorkspaceConfigurationPullRequest",
          output: {
            repository: "reintersect/reintersect",
            number: 1428,
            title: "Configure agent workspace",
            url: "https://github.com/reintersect/reintersect/pull/1428",
            draft: true,
            branch: "reintersect/configure-agent-workspace",
          },
        }),
      },
      {
        label: "PR failure",
        part: toolPart({
          name: "SubmitDraftPullRequest",
          state: "output-error",
          errorText: "Branch protection rejected the push",
        }),
      },
    ],
  },
  {
    title: "Browser",
    description:
      "Browser steps in running, settled, empty, failed, and declined states. Settled runs collapse into one row in a chain.",
    items: [
      {
        label: "Opening a page",
        part: toolPart({
          name: "BrowserNavigate",
          state: "input-available",
          input: { url: PREVIEW_URL },
        }),
      },
      {
        label: "Opened the preview",
        note: "The subject is the loaded URL as host and path",
        part: toolPart({
          name: "BrowserOpenPreview",
          input: { previewId: "preview-dashboard", path: "/agents", origin: "loopback" },
          output: browserActionOutput(PREVIEW_URL, "Agents"),
        }),
      },
      {
        label: "Clicking",
        part: toolPart({ name: "BrowserClick", state: "input-available", input: signInInput }),
      },
      {
        label: "Clicked",
        part: toolPart({
          name: "BrowserClick",
          input: signInInput,
          output: browserActionOutput(PREVIEW_URL, "Agents"),
        }),
      },
      {
        label: "Typed",
        part: toolPart({
          name: "BrowserType",
          input: { ref: "e14", element: "Email", text: "founder@example.com" },
          output: browserActionOutput(PREVIEW_URL, "Agents"),
        }),
      },
      {
        label: "Taking a screenshot",
        part: toolPart({
          name: "BrowserScreenshot",
          state: "input-available",
          input: { fullPage: true },
        }),
      },
      {
        label: "Screenshot",
        note: "The file tile renders from the published attachment in the reply",
        part: toolPart({
          name: "BrowserScreenshot",
          input: { fullPage: true },
          output: { ...capturedScreenshotOutput, url: PREVIEW_URL, width: 1280, height: 2140 },
        }),
      },
      {
        label: "Console errors",
        part: toolPart({
          name: "BrowserConsoleMessages",
          input: { level: "error", all: false },
          output: {
            messages: [
              {
                type: "error",
                text: "Failed to load resource: 404",
                at: "2026-09-22T10:00:00.000Z",
              },
              {
                type: "error",
                text: "Uncaught TypeError: x is undefined",
                at: "2026-09-22T10:00:01.000Z",
              },
            ],
            count: 2,
          },
        }),
      },
      {
        label: "Empty console",
        note: "No errors reads as a result, not a missing step",
        part: toolPart({
          name: "BrowserConsoleMessages",
          input: { level: "error", all: false },
          output: { messages: [], count: 0 },
        }),
      },
      {
        label: "No matches",
        part: toolPart({
          name: "BrowserFind",
          input: { text: "Welcome back", match: "text" },
          output: { matches: [], count: 0, truncated: false },
        }),
      },
      {
        label: "Script running",
        part: toolPart({
          name: "RunPlaywrightScript",
          state: "input-available",
          input: { filePath: "e2e/scripts/check-onboarding.ts", timeoutSeconds: 60 },
        }),
      },
      {
        label: "Script settled",
        part: toolPart({
          name: "EvalPlaywrightScript",
          input: { script: "async ({ page }) => page.title()", timeoutSeconds: 60 },
          output: {
            ...browserActionOutput(PREVIEW_URL, "Agents"),
            value: '"Agents"',
            logs: [],
            durationMs: 184,
          },
        }),
      },
      {
        label: "Stale ref",
        note: "BROWSER_FAILED with the Playwright message as context",
        part: toolPart({
          name: "BrowserClick",
          state: "output-error",
          input: signInInput,
          errorText: staleRefError,
        }),
      },
      {
        label: "Browser unavailable",
        part: toolPart({
          name: "BrowserNavigate",
          state: "output-error",
          input: { url: PREVIEW_URL },
          errorText: actionableError({
            code: "BROWSER_UNAVAILABLE",
            message: "The browser did not start in this sandbox.",
          }),
        }),
      },
      {
        label: "Script threw",
        part: toolPart({
          name: "EvalPlaywrightScript",
          state: "output-error",
          input: { script: "async ({ page }) => page.click('#missing')", timeoutSeconds: 60 },
          errorText: actionableError({
            code: "SCRIPT_FAILED",
            message: "page.click: Timeout 5000ms exceeded.",
          }),
        }),
      },
      {
        label: "Declined",
        part: toolPart({ name: "BrowserClick", state: "output-denied", input: signInInput }),
      },
    ],
  },
  {
    title: "Errors",
    description:
      "Structured tool failures with hashes, failed hunks, recovery guidance, and references.",
    items: [
      {
        label: "Stale file",
        note: "Hash mismatch with recovery guidance",
        part: toolPart({
          name: "EditFile",
          state: "output-error",
          input: { path: "src/lib/server/agent.ts" },
          errorText: actionableError({
            code: "STALE_FILE",
            message: "The file changed after it was last read; re-read it before editing.",
            path: "src/lib/server/agent.ts",
            expectedHash: "9c1f6d2ea410b7c4",
            currentHash: "5b8a03fd97e21c66",
            suggestedRecovery:
              "Read src/lib/server/agent.ts again and reapply the edit against the current content.",
            correlationId: "01J9WT5Q4N8ZP3",
          }),
        }),
      },
      {
        label: "Missing path",
        note: "Similar paths suggested for a misspelt file",
        part: toolPart({
          name: "ReadFile",
          state: "output-error",
          input: { path: "src/lib/server/agnet.ts" },
          errorText: actionableError({
            code: "PATH_NOT_FOUND",
            message: "The file was not found.",
            path: "src/lib/server/agnet.ts",
            similarPaths: ["src/lib/server/agent.ts", "src/lib/server/agent.test.ts"],
            suggestedRecovery: "List or search the repository to find the current path.",
          }),
        }),
      },
      {
        label: "Rejected working directory",
        note: "Allowed values listed for a working directory outside the repository",
        part: toolPart({
          name: "RunCommand",
          state: "output-error",
          input: { command: "pnpm test", cwd: "/reintersect/sandbox/other" },
          errorText: actionableError({
            code: "PATH_OUTSIDE_REPOSITORY",
            message: "The working directory is outside the open repository.",
            path: "/reintersect/sandbox/other",
            acceptedForms: [".", "apps/dashboard", "/reintersect/sandbox/repositories/reintersect"],
            suggestedRecovery:
              "Use '.', a repository-relative path, or the working directory shown when the repository opened.",
          }),
        }),
      },
      {
        label: "Setup failed",
        note: "Failed setup step with its output as context",
        part: toolPart({
          name: "OpenRepository",
          state: "output-error",
          input: { repositoryId: "1", branchName: "reintersect/add-live-command-streaming" },
          errorText: actionableError({
            code: "SETUP_FAILED",
            message:
              "Repository setup couldn't run the workspace init commands. This command failed: pnpm install --frozen-lockfile",
            context:
              'ERR_PNPM_OUTDATED_LOCKFILE  Cannot install with "frozen-lockfile" because pnpm-lock.yaml is not up to date with package.json\n\nNote that in CI environments this setting is true by default.',
            suggestedRecovery:
              "Read the setup output above, then fix reintersect.toml or the failing command and open the repository again.",
          }),
        }),
      },
      {
        label: "Minimal",
        note: "Code and message only",
        part: toolPart({
          name: "CreateFile",
          state: "output-error",
          input: { path: "reintersect.toml" },
          errorText: actionableError({
            code: "FILE_ALREADY_EXISTS",
            message: "reintersect.toml already exists at the repository root.",
          }),
        }),
      },
    ],
  },
  {
    title: "Retired tools",
    description:
      "Tools the agent no longer has that still appear in saved conversations. They keep their original labels.",
    items: [
      {
        label: "CaptureScreenshot",
        note: "Replaced by BrowserScreenshot",
        part: toolPart({
          name: "CaptureScreenshot",
          input: { url: "https://preview-5173.reintersect.dev/agents", fullPage: true },
          output: capturedScreenshotOutput,
        }),
      },
    ],
  },
];

export interface CodingGroupShowcase {
  title: string;
  note: string;
  parts: ReadonlyArray<CodingToolPart>;
}

const readPart = (path: string, state: CodingToolPart["state"] = "output-available") =>
  toolPart({
    name: "ReadFile",
    state,
    input: { path },
    output: state === "output-available" ? { content: "" } : undefined,
  });

const editPart = (
  path: string,
  change: Partial<{
    status: string;
    additions: number;
    deletions: number;
    patch: string;
    previousPath: string;
  }> = {},
) =>
  toolPart({
    name: "EditFile",
    input: { path },
    output: {
      summary: `Edited ${path}`,
      changes: [
        {
          path,
          status: change.status ?? "modified",
          patch: change.patch ?? editPatch,
          binary: false,
          additions: change.additions ?? 3,
          deletions: change.deletions ?? 1,
          ...(change.previousPath === undefined ? {} : { previousPath: change.previousPath }),
        },
      ],
    },
  });

const browserStep = (name: CodingToolName, input: unknown, title = "Agents") =>
  toolPart({ name, input, output: browserActionOutput(PREVIEW_URL, title) });

export const codingGroupShowcases: ReadonlyArray<CodingGroupShowcase> = [
  {
    title: "Read run",
    note: "Three reads collapse into one row; expand for the paths",
    parts: [
      readPart("src/routes/+page.svelte"),
      readPart("src/lib/components/agents/parts/codingActivity.ts"),
      readPart("package.json"),
    ],
  },
  {
    title: "Read run with interleaved search",
    note: "The search renders on its own row after the group",
    parts: [
      readPart("src/lib/server/agent.ts"),
      toolPart({ name: "SearchFiles", input: { query: "workspace" }, output: { matches: [] } }),
      readPart("apps/backend/src/api.ts"),
      readPart("apps/backend/src/rpc.ts"),
    ],
  },
  {
    title: "Read run split by a failure",
    note: "Failures stand alone; the run restarts after them",
    parts: [
      readPart("src/app.css"),
      readPart("src/app.html"),
      toolPart({
        name: "ReadFile",
        state: "output-error",
        input: { path: ".env" },
        errorText: "File not found",
      }),
      readPart("vite.config.ts"),
      readPart("svelte.config.js"),
    ],
  },
  {
    title: "Streaming read run",
    note: "The last read is still in flight",
    parts: [
      readPart("src/lib/constants.ts"),
      readPart("src/lib/logger.ts"),
      readPart("src/hooks.client.ts", "input-streaming"),
    ],
  },
  {
    title: "Edit run",
    note: "Pooled totals on the group row; per-file steps inside",
    parts: [
      editPart("src/routes/+page.svelte"),
      editPart("src/lib/components/Hero.svelte", { additions: 12, deletions: 4 }),
      editPart("src/lib/components/Footer.svelte", { additions: 2, deletions: 2 }),
    ],
  },
  {
    title: "Streaming edit run",
    note: "In-flight edits stay inside the group row until they land",
    parts: [
      editPart("src/routes/+page.svelte"),
      editPart("src/lib/components/Hero.svelte", { additions: 12, deletions: 4 }),
      toolPart({
        name: "EditFile",
        state: "input-available",
        input: { path: "apps/dashboard/e2e/fixtures/onboarding.ts" },
      }),
      toolPart({
        name: "EditFile",
        state: "input-streaming",
        input: { path: "apps/dashboard/e2e/authenticated/onboarding/onboarding.spec.ts" },
      }),
    ],
  },
  {
    title: "Mixed change run",
    note: "Edits, a new file, and a rename pool into one Changed row",
    parts: [
      editPart("src/routes/+page.svelte"),
      editPart("reintersect.toml", {
        status: "created",
        additions: 8,
        deletions: 0,
        patch: configPatch,
      }),
      editPart("src/codingAgent.ts", {
        status: "renamed",
        additions: 0,
        deletions: 0,
        patch: renamePatch,
        previousPath: "src/agent.ts",
      }),
    ],
  },
  {
    title: "Browser run",
    note: "Settled steps collapse; the screenshot keeps its own row",
    parts: [
      browserStep("BrowserOpenPreview", { previewId: "preview-dashboard", path: "/agents" }),
      toolPart({
        name: "BrowserSnapshot",
        input: {},
        output: {
          url: PREVIEW_URL,
          title: "Agents",
          snapshot: "",
          snapshotKind: "full",
          truncated: false,
        },
      }),
      browserStep("BrowserClick", { ref: "e7", element: "New agent" }),
      browserStep("BrowserType", { ref: "e14", element: "Agent name", text: "Release notes" }),
      browserStep("BrowserPressKey", { key: "Enter" }),
      browserStep("BrowserWaitFor", { until: "textVisible", text: "Release notes" }),
      toolPart({
        name: "BrowserScreenshot",
        input: {},
        output: { ...capturedScreenshotOutput, url: PREVIEW_URL, width: 1280, height: 800 },
      }),
      toolPart({
        name: "BrowserConsoleMessages",
        input: { level: "error", all: false },
        output: { messages: [], count: 0 },
      }),
      toolPart({
        name: "BrowserNetworkRequests",
        input: { filter: "/api", static: false },
        output: { requests: [], count: 4 },
      }),
    ],
  },
  {
    title: "Browser run split by a failure",
    note: "A stale ref stands alone with its recovery guidance",
    parts: [
      browserStep("BrowserNavigate", { url: PREVIEW_URL }),
      browserStep("BrowserHover", { ref: "e9", element: "Workspace menu" }),
      toolPart({
        name: "BrowserClick",
        state: "output-error",
        input: signInInput,
        errorText: staleRefError,
      }),
      browserStep("BrowserSnapshot", {}),
      browserStep("BrowserClick", { ref: "e31", element: "Sign in button" }),
    ],
  },
  {
    title: "Streaming browser run",
    note: "The running step stays on its own row until it settles",
    parts: [
      browserStep("BrowserNavigate", { url: PREVIEW_URL }),
      browserStep("BrowserSnapshot", {}),
      toolPart({ name: "BrowserClick", state: "input-available", input: signInInput }),
    ],
  },
];

export const codingChainParts: ReadonlyArray<CodingToolPart> = [
  toolPart({ name: "OpenRepository", output: openedRepositoryOutput }),
  toolPart({
    name: "ReadFile",
    input: { path: "src/routes/+page.svelte" },
    output: { content: "{}" },
  }),
  toolPart({ name: "SearchFiles", input: { query: "title" }, output: { matches: [] } }),
  toolPart({
    name: "EditFile",
    input: { path: "src/routes/+page.svelte" },
    output: editedPageOutput,
  }),
  toolPart({ name: "RunCommand", output: completedCommand("completed") }),
  browserStep("BrowserOpenPreview", { previewId: "preview-dashboard", path: "/agents" }),
  toolPart({
    name: "BrowserScreenshot",
    input: {},
    output: { ...capturedScreenshotOutput, url: PREVIEW_URL, width: 1280, height: 800 },
  }),
  toolPart({ name: "CommitChanges", output: commitOutput }),
  toolPart({ name: "SubmitDraftPullRequest", output: draftPullRequestOutput }),
];
