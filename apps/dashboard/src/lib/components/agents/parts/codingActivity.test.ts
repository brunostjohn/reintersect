import type { CodingToolPart, CommandOutput, RepositorySetupStep } from "./codingActivity";
import type { AllParts, ChainPart } from "./types";
import { encodeRepositorySetupProgress } from "@reintersect/effect/schema";
import { describe, expect, it } from "vitest";
import { previewOf } from "./chainPreviewFixtures";
import {
  describePullRequestChecks,
  describePullRequestReviews,
  displayPath,
  formatElapsed,
  getCodingToolPart,
  getCommandOutput,
  getFileChangeOutput,
  getPullRequestStatusOutput,
  isHiddenCodingTool,
  isOngoingCodingCommand,
  resolveCommandOutput,
  resolveRepositorySetup,
  visibleSetupSteps,
} from "./codingActivity";
import {
  getCodingActivityIcon,
  getCodingActivityLabel,
  getCodingActivityLabelParts,
} from "./codingLabels";
import {
  codingChainParts,
  codingShowcaseGroups,
  commandControlsPart,
  liveSetupPart,
} from "./codingShowcaseFixtures";

const part = (value: unknown) => value as AllParts;

const codingPart = (value: unknown) => {
  const resolved = getCodingToolPart(part(value));

  if (!resolved) throw new Error("expected a coding tool part");

  return resolved;
};

const unregisteredPart = (value: unknown) => value as CodingToolPart;

const structuredError = (options: { code: string; message: string; path?: string }) =>
  JSON.stringify({ error: { _tag: "CodingActionableError", ...options } });

const openedRepository = {
  repositoryId: "123",
  fullName: "reintersect/reintersect",
  defaultBranch: "dev",
  branch: "reintersect/add-agent-names",
  workDir: "/workspace/reintersect",
};

const completedSetup = {
  taskId: "task-setup",
  state: "completed",
  durationMilliseconds: 1200,
  steps: [],
  warnings: [],
};

const preview = {
  previewId: "preview-1",
  port: 5173,
  protocol: "http",
  url: "https://preview-5173.example.test",
  status: "active",
};

const settledTask = {
  taskId: "task-1",
  kind: "command",
  description: "pnpm build",
  state: "completed",
  startedAt: "2026-08-28T12:00:00.000Z",
  finishedAt: "2026-08-28T12:01:00.000Z",
};

const draftPullRequest = {
  repository: "reintersect/app",
  number: 42,
  title: "Add coding tools",
  url: "https://github.com/reintersect/app/pull/42",
  draft: true,
  branch: "reintersect/add-coding-tools",
};

const runningCommand: CommandOutput = {
  commandId: "command-1",
  command: "pnpm dev",
  status: "running",
  startedAt: "2026-08-28T12:00:00.000Z",
  totalBytes: 12,
};

describe("coding activity", () => {
  it("recognizes coding tools and hides infrastructure and command-control calls", () => {
    const repositories = getCodingToolPart(
      part({ type: "tool-ListRepositories", state: "input-available", toolCallId: "repos" }),
    );
    const openRepository = getCodingToolPart(
      part({ type: "tool-OpenRepository", state: "input-available", toolCallId: "open" }),
    );
    const read = getCodingToolPart(
      part({ type: "tool-ReadFile", state: "input-available", toolCallId: "read" }),
    );
    const commandControls = ["CheckCommand", "SendCommandInput", "StopCommand"].map((name) =>
      getCodingToolPart(part({ type: `tool-${name}`, state: "input-available", toolCallId: name })),
    );

    expect(repositories && isHiddenCodingTool(repositories)).toBe(true);
    expect(commandControls.every((control) => control && isHiddenCodingTool(control))).toBe(true);
    expect(openRepository && isHiddenCodingTool(openRepository)).toBe(false);
    expect(read && isHiddenCodingTool(read)).toBe(false);
    expect(getCodingToolPart(part({ type: "tool-SearchReintersect" }))).toBeUndefined();
  });

  it("renders repository setup and root file listing labels", () => {
    const openRepository = getCodingToolPart(
      part({
        type: "tool-OpenRepository",
        state: "output-available",
        toolCallId: "open",
        output: { ...openedRepository, setup: completedSetup },
      }),
    );
    const listFiles = getCodingToolPart(
      part({
        type: "tool-ListFiles",
        state: "output-available",
        toolCallId: "list",
        input: { path: "." },
        output: { path: ".", entries: [] },
      }),
    );

    expect(openRepository && getCodingActivityLabel(openRepository)).toBe(
      "Set up reintersect/reintersect.",
    );
    expect(listFiles && getCodingActivityLabel(listFiles)).toBe("Listed repository files.");
  });

  it("uses distinct file operation icons", () => {
    expect(getCodingActivityIcon("ReadFile")).toEqual({ type: "bookOpen" });
    expect(getCodingActivityIcon("ListFiles")).toEqual({ type: "folderOpen" });
    expect(getCodingActivityIcon("SearchFiles")).toEqual({ type: "folderSearch" });
    expect(getCodingActivityIcon("EditFile")).toEqual({ type: "pencil" });
    expect(getCodingActivityIcon("DownloadAsset")).toEqual({ type: "file" });
  });

  it("labels an attachment download without exposing the asset id", () => {
    const downloading = codingPart({
      type: "tool-DownloadAsset",
      state: "input-available",
      toolCallId: "download",
      input: { assetId: "tz9wq3k1m7x5c0bd82jvhr4n" },
    });
    const downloaded = codingPart({
      type: "tool-DownloadAsset",
      state: "output-available",
      toolCallId: "download",
      input: { assetId: "tz9wq3k1m7x5c0bd82jvhr4n" },
      output: {
        path: "/reintersect/sandbox/attachments/deck.pdf",
        bytes: 2048,
        mediaCategory: "pdf",
      },
    });
    const failed = codingPart({
      type: "tool-DownloadAsset",
      state: "output-error",
      toolCallId: "download",
      errorText: "boom",
    });

    expect(getCodingActivityLabel(downloading)).toBe("Downloading an attachment…");
    expect(getCodingActivityLabel(downloaded)).toBe("Downloaded an attachment.");
    expect(getCodingActivityLabel(failed)).toBe("Couldn't download the attachment. Try again.");
  });

  it("labels marking a pull request ready and closing it", () => {
    const pullRequest = {
      repository: "org/repo",
      number: 42,
      url: "https://github.com/org/repo/pull/42",
      branch: "reintersect/add-coding-tools",
    };
    const marking = codingPart({
      type: "tool-MarkPullRequestReady",
      state: "input-available",
      toolCallId: "ready",
      input: {},
    });
    const marked = codingPart({
      type: "tool-MarkPullRequestReady",
      state: "output-available",
      toolCallId: "ready",
      input: {},
      output: { ...pullRequest, draft: false, alreadyReady: false },
    });
    const closing = codingPart({
      type: "tool-ClosePullRequest",
      state: "input-available",
      toolCallId: "close",
      input: {},
    });
    const closed = codingPart({
      type: "tool-ClosePullRequest",
      state: "output-available",
      toolCallId: "close",
      input: {},
      output: { ...pullRequest, state: "closed", alreadyClosed: false },
    });

    expect(getCodingActivityIcon("MarkPullRequestReady")).toEqual({ type: "pullRequest" });
    expect(getCodingActivityIcon("ClosePullRequest")).toEqual({ type: "pullRequest" });
    expect(getCodingActivityLabel(marking)).toBe("Marking the pull request ready for review…");
    expect(getCodingActivityLabelParts(marked)).toEqual([
      { kind: "text", text: "Marked pull request " },
      { kind: "subject", text: "#42" },
      { kind: "text", text: " ready for review." },
    ]);
    expect(getCodingActivityLabel(closing)).toBe("Closing the pull request…");
    expect(getCodingActivityLabel(closed)).toBe("Closed pull request #42.");
  });

  it("renders compact read and search labels from persisted inputs", () => {
    const read = getCodingToolPart(
      part({
        type: "tool-ReadFile",
        state: "output-available",
        toolCallId: "read",
        input: { path: "src/index.ts" },
        output: {},
      }),
    );
    const search = getCodingToolPart(
      part({
        type: "tool-SearchFiles",
        state: "input-available",
        toolCallId: "search",
        input: { query: "Vercel" },
      }),
    );

    expect(read && getCodingActivityLabel(read)).toBe("Read src/index.ts.");
    expect(search && getCodingActivityLabel(search)).toBe("Searching files for “Vercel”…");
  });

  it("shows a mounted attachment as its bare file name", () => {
    const attachment = codingPart({
      type: "tool-ReadFile",
      state: "output-available",
      toolCallId: "read-attachment",
      input: {
        path: "/mnt/reintersect-attachments/nk7q2m0lb8xw4c1jd93hfz6v/tz9wq3k1m7x5c0bd82jvhr4n-Q3 report.pdf",
      },
      output: {},
    });
    const missing = codingPart({
      type: "tool-ReadFile",
      state: "output-error",
      toolCallId: "read-missing",
      errorText: structuredError({
        code: "PATH_NOT_FOUND",
        message: "No such file",
        path: "/mnt/reintersect-attachments/nk7q2m0lb8xw4c1jd93hfz6v/tz9wq3k1m7x5c0bd82jvhr4n-notes.md",
      }),
    });

    expect(getCodingActivityLabel(attachment)).toBe("Read Q3 report.pdf.");
    expect(getCodingActivityLabel(missing)).toBe("No file at notes.md.");
    expect(displayPath("src/index.ts")).toBe("src/index.ts");
    expect(displayPath("apps/dashboard/my-report-final.md")).toBe(
      "apps/dashboard/my-report-final.md",
    );
    expect(displayPath("/mnt/reintersect-attachments/nk7q2m0lb8xw4c1jd93hfz6v/plain.txt")).toBe(
      "plain.txt",
    );
  });

  it("drops the sandbox root from absolute tool paths", () => {
    expect(displayPath("/reintersect/sandbox/repositories/acme-widget/src/index.ts")).toBe(
      "src/index.ts",
    );
    expect(displayPath("/reintersect/sandbox/tanstack-todos/package.json")).toBe(
      "tanstack-todos/package.json",
    );
    expect(displayPath("/reintersect/sandbox")).toBe("/reintersect/sandbox");
    expect(displayPath("/reintersect/sandbox/repositories/acme-widget")).toBe(
      "/reintersect/sandbox/repositories/acme-widget",
    );
    expect(
      displayPath(
        "/mnt/reintersect-attachments/nk7q2m0lb8xw4c1jd93hfz6v/tz9wq3k1m7x5c0bd82jvhr4n-notes.md",
      ),
    ).toBe("notes.md");
  });

  it("names the publish step by the files it delivered", () => {
    const publishing = codingPart({
      type: "tool-PublishFiles",
      state: "input-available",
      toolCallId: "publish",
      input: { paths: ["out/report.pdf"] },
    });
    const published = codingPart({
      type: "tool-PublishFiles",
      state: "output-available",
      toolCallId: "publish",
      input: { paths: ["out/report.pdf", "out/summary.csv"] },
      output: {
        files: [
          { attachmentId: "a1", fileName: "report.pdf", mimeType: "application/pdf", fileSize: 12 },
          { attachmentId: "a2", fileName: "summary.csv", mimeType: "text/csv", fileSize: 8 },
        ],
      },
    });
    const single = codingPart({
      ...published,
      output: {
        files: [
          { attachmentId: "a1", fileName: "report.pdf", mimeType: "application/pdf", fileSize: 12 },
        ],
      },
    });

    expect(getCodingActivityIcon("PublishFiles")).toEqual({ type: "upload" });
    expect(getCodingActivityLabel(publishing)).toBe("Publishing files…");
    expect(getCodingActivityLabel(published)).toBe("Published 2 files.");
    expect(getCodingActivityLabel(single)).toBe("Published 1 file.");
  });

  it("explains a publish that named a repository that is not open", () => {
    const notOpen = codingPart({
      type: "tool-PublishFiles",
      state: "output-error",
      toolCallId: "publish-not-open",
      errorText: structuredError({
        code: "REPOSITORY_NOT_OPEN",
        message: 'No open repository has the ID "sandbox".',
      }),
    });

    expect(getCodingActivityLabel(notOpen)).toBe(
      "Couldn't publish the files. That repository isn't open.",
    );
  });

  it("explains a Git status that did not say which repository it meant", () => {
    const ambiguous = codingPart({
      type: "tool-GitStatus",
      state: "output-error",
      toolCallId: "status-ambiguous",
      errorText: structuredError({
        code: "REPOSITORY_AMBIGUOUS",
        message: "Several repositories are open.",
      }),
    });

    expect(getCodingActivityLabel(ambiguous)).toBe(
      "Couldn't check Git status. Several repositories are open.",
    );
  });

  it("explains a file that is not text", () => {
    const unsupported = codingPart({
      type: "tool-ReadFile",
      state: "output-error",
      toolCallId: "read-binary",
      errorText: structuredError({ code: "UNSUPPORTED_MEDIA", message: "Not text" }),
    });

    expect(getCodingActivityLabel(unsupported)).toBe(
      "Couldn't read the file. That file isn't text.",
    );
  });

  it("decodes file changes with line counts", () => {
    const edit = getCodingToolPart(
      part({
        type: "tool-EditFile",
        state: "output-available",
        toolCallId: "edit",
        output: {
          summary: "Edited src/index.ts",
          changes: [
            {
              path: "src/index.ts",
              status: "modified",
              patch: "@@ -1 +1 @@\n-old\n+new",
              binary: false,
              additions: 1,
              deletions: 1,
            },
          ],
        },
      }),
    );

    expect(edit && getFileChangeOutput(edit)).toMatchObject({
      summary: "Edited src/index.ts",
      changes: [{ additions: 1, deletions: 1 }],
    });
    expect(edit && getCodingActivityLabel(edit)).toBe("Edited src/index.ts.");
  });

  it("identifies durable running commands and formats elapsed time", () => {
    const command = getCodingToolPart(
      part({
        type: "tool-StartCommand",
        state: "output-available",
        toolCallId: "command",
        output: {
          commandId: "command-1",
          command: "pnpm dev",
          status: "running",
          startedAt: "2026-08-28T12:00:00.000Z",
          outputTruncated: false,
        },
      }),
    );

    expect(command && getCommandOutput(command)?.command).toBe("pnpm dev");
    expect(isOngoingCodingCommand(part(command))).toBe(true);
    expect(formatElapsed(3900)).toBe("3s");
    expect(formatElapsed(125_000)).toBe("2m 5s");
  });

  it("distinguishes command timeouts from other tool failures", () => {
    const timedOut = getCodingToolPart(
      part({
        type: "tool-RunCommand",
        state: "output-error",
        toolCallId: "timeout",
        errorText: "Command timed out after 30 seconds",
      }),
    );
    const failed = getCodingToolPart(
      part({
        type: "tool-RunCommand",
        state: "output-error",
        toolCallId: "failed",
        errorText: "Process exited with status 1",
      }),
    );

    expect(timedOut && getCodingActivityLabel(timedOut)).toBe(
      "Timed out trying to run the command. Try again.",
    );
    expect(failed && getCodingActivityLabel(failed)).toBe("Couldn't run the command. Try again.");
  });

  it("settles streaming repository setup only on the final chunk", () => {
    const output = { ...openedRepository, setup: completedSetup };
    const base = { type: "tool-OpenRepository", state: "output-available", toolCallId: "open" };

    expect(getCodingActivityLabel(codingPart({ ...base, output, preliminary: true }))).toBe(
      "Setting up reintersect/reintersect…",
    );
    expect(getCodingActivityLabel(codingPart({ ...base, output }))).toBe(
      "Set up reintersect/reintersect.",
    );
  });

  it("labels an opened repository by whether its setup task finished", () => {
    const base = { type: "tool-OpenRepository", state: "output-available", toolCallId: "open" };
    const settingUp = codingPart({
      ...base,
      output: { ...openedRepository, setup: { ...completedSetup, state: "running" } },
    });
    const withoutSetup = codingPart({ ...base, output: openedRepository });

    expect(getCodingActivityLabel(settingUp)).toBe("Opened reintersect/reintersect.");
    expect(getCodingActivityLabel(withoutSetup)).toBe("Opened reintersect/reintersect.");
  });

  it("hides settled tool version checks from the repository setup steps", () => {
    const provisionCommand =
      "if command -v 'uv' >/dev/null 2>&1 && uv --version; then exit 0; fi; curl -LsSf https://astral.sh/uv/install.sh | sh";
    const steps: RepositorySetupStep[] = [
      { command: "pnpm install --frozen-lockfile", output: "" },
      { command: provisionCommand, output: "" },
      { command: "command -v 'node' >/dev/null && node --version", output: "v22.20.0\n" },
      { command: "command -v 'pnpm' >/dev/null && pnpm --version", output: "", state: "running" },
      { command: "command -v 'node' >/dev/null && pnpm --version", output: "11.15.1\n" },
      { command: "command -v 'bun' >/dev/null && bun --version", output: "", state: "failed" },
    ];

    expect(visibleSetupSteps(steps).map(({ command }) => command)).toEqual([
      "pnpm install --frozen-lockfile",
      provisionCommand,
      "command -v 'node' >/dev/null && pnpm --version",
      "command -v 'bun' >/dev/null && bun --version",
    ]);
    expect(visibleSetupSteps([])).toEqual([]);
  });

  it("labels background task waits by whether every task settled", () => {
    const waiting = codingPart({
      type: "tool-AwaitTasks",
      state: "input-available",
      toolCallId: "await",
      input: {},
    });
    const finished = codingPart({
      type: "tool-AwaitTasks",
      state: "output-available",
      toolCallId: "await",
      output: { tasks: [settledTask], allDone: true },
    });
    const boundElapsed = codingPart({
      ...finished,
      output: { tasks: [{ ...settledTask, state: "running" }], allDone: false },
    });

    expect(getCodingActivityIcon("AwaitTasks")).toEqual({ type: "terminal" });
    expect(getCodingActivityLabel(waiting)).toBe("Waiting for background tasks…");
    expect(getCodingActivityLabel(finished)).toBe("Background tasks finished.");
    expect(getCodingActivityLabel(boundElapsed)).toBe("Waited for background tasks.");
  });

  it("keeps immediate background task checks out of the activity feed", () => {
    const checked = codingPart({
      type: "tool-CheckTasks",
      state: "output-available",
      toolCallId: "check",
      output: { tasks: [settledTask], allDone: true },
    });

    expect(isHiddenCodingTool(checked)).toBe(true);
    expect(getCodingActivityLabel(checked)).toBe("Checked background tasks.");
  });

  it("counts every preview a publish produced", () => {
    const base = { type: "tool-StartPreview", state: "output-available", toolCallId: "preview" };
    const publishing = codingPart({ ...base, state: "input-available", input: {} });
    const many = codingPart({
      ...base,
      output: { previews: [preview, { ...preview, previewId: "preview-2", port: 6006 }] },
    });
    const single = codingPart({ ...base, output: { previews: [preview] } });

    expect(getCodingActivityLabel(publishing)).toBe("Publishing previews…");
    expect(getCodingActivityLabel(many)).toBe("Published 2 previews.");
    expect(getCodingActivityLabel(single)).toBe("Published 1 preview.");
  });

  it("counts the screenshots a capture produced", () => {
    const file = {
      name: "agents",
      attachmentId: "s1",
      fileName: "agents.png",
      mimeType: "image/png",
      fileSize: 1024,
    };
    const base = {
      type: "tool-CaptureScreenshot",
      state: "output-available",
      toolCallId: "capture",
    };
    const capturing = unregisteredPart({
      ...base,
      state: "input-available",
      input: { url: "https://example.test" },
    });
    const single = unregisteredPart({ ...base, output: { files: [file] } });
    const many = unregisteredPart({
      ...base,
      output: { files: [file, { ...file, name: "agents-dark", fileName: "agents-dark.png" }] },
    });
    const failed = unregisteredPart({
      ...base,
      state: "output-error",
      errorText: structuredError({ code: "SCREENSHOT_FAILED", message: "Navigation failed." }),
    });

    expect(getCodingActivityLabel(capturing)).toBe("Capturing a screenshot…");
    expect(getCodingActivityLabel(single)).toBe("Captured a screenshot.");
    expect(getCodingActivityLabel(many)).toBe("Captured 2 screenshots.");
    expect(getCodingActivityLabel(failed)).toBe(
      "Couldn't capture a screenshot. The browser could not complete the capture.",
    );
  });

  it("still resolves retired CaptureScreenshot parts from saved conversations", () => {
    const retired = codingPart({
      type: "tool-CaptureScreenshot",
      state: "output-available",
      toolCallId: "retired",
      output: { files: [] },
    });

    expect(getCodingActivityIcon("CaptureScreenshot")).toEqual({ type: "upload" });
    expect(isHiddenCodingTool(retired)).toBe(false);
  });

  it("names the missing path in structured not-found failures", () => {
    const missingFile = codingPart({
      type: "tool-ReadFile",
      state: "output-error",
      toolCallId: "read",
      input: { path: "src/missing.ts" },
      errorText: structuredError({
        code: "PATH_NOT_FOUND",
        message: "No such file.",
        path: "src/missing.ts",
      }),
    });
    const missingDirectory = codingPart({
      type: "tool-ListFiles",
      state: "output-error",
      toolCallId: "list",
      errorText: structuredError({
        code: "PATH_NOT_FOUND",
        message: "No such directory.",
        path: "src/nowhere",
      }),
    });
    const pathless = codingPart({
      type: "tool-SearchFiles",
      state: "output-error",
      toolCallId: "search",
      errorText: structuredError({ code: "PATH_NOT_FOUND", message: "No such path." }),
    });

    expect(getCodingActivityLabelParts(missingFile)).toEqual([
      { kind: "text", text: "No file at " },
      { kind: "subject", text: "src/missing.ts" },
      { kind: "text", text: "." },
    ]);
    expect(getCodingActivityLabel(missingDirectory)).toBe("No directory at src/nowhere.");
    expect(getCodingActivityLabel(pathless)).toBe(
      "Couldn't search the files. That path doesn't exist.",
    );
  });

  it("describes directory, permission, environment and internal failures", () => {
    const notADirectory = codingPart({
      type: "tool-ListFiles",
      state: "output-error",
      toolCallId: "list",
      errorText: structuredError({
        code: "NOT_A_DIRECTORY",
        message: "Not a directory.",
        path: "package.json",
      }),
    });
    const denied = codingPart({
      type: "tool-DeleteFile",
      state: "output-error",
      toolCallId: "delete",
      errorText: structuredError({ code: "PERMISSION_DENIED", message: "Denied." }),
    });
    const unavailable = codingPart({
      type: "tool-RunCommand",
      state: "output-error",
      toolCallId: "run",
      errorText: structuredError({ code: "ENVIRONMENT_UNAVAILABLE", message: "Gone." }),
    });
    const internal = codingPart({
      type: "tool-CommitChanges",
      state: "output-error",
      toolCallId: "commit",
      errorText: structuredError({ code: "INTERNAL_FAILURE", message: "Boom." }),
    });

    expect(getCodingActivityLabelParts(notADirectory)).toEqual([
      { kind: "subject", text: "package.json" },
      { kind: "text", text: " isn't a directory." },
    ]);
    expect(getCodingActivityLabel(denied)).toBe(
      "Couldn't delete the file. The coding environment denied permission.",
    );
    expect(getCodingActivityLabel(unavailable)).toBe(
      "Couldn't run the command. The coding environment isn't available. Try again.",
    );
    expect(getCodingActivityLabel(internal)).toBe(
      "Couldn't commit the changes. The coding environment hit an error. Try again.",
    );
  });

  it("separates the commit sha from its message with a colon", () => {
    const commit = codingPart({
      type: "tool-CommitChanges",
      state: "output-available",
      toolCallId: "commit",
      output: {
        repository: "reintersect/app",
        sha: "0123456789abcdef",
        message: "feat: add coding tools",
        filesChanged: 2,
        additions: 10,
        deletions: 3,
      },
    });
    const label = getCodingActivityLabel(commit);

    expect(label).toBe("Committed 0123456: feat: add coding tools");
    expect(label).not.toContain("\u2014");
  });

  it("labels draft pull request upserts by status and settlement", () => {
    const base = {
      type: "tool-SubmitDraftPullRequest",
      state: "output-available",
      toolCallId: "pr",
    };
    const updating = codingPart({
      ...base,
      preliminary: true,
      output: { ...draftPullRequest, status: "updated" },
    });
    const updated = codingPart({ ...base, output: { ...draftPullRequest, status: "updated" } });
    const created = codingPart({ ...base, output: { ...draftPullRequest, status: "created" } });
    const legacy = codingPart({ ...base, output: draftPullRequest });
    const pending = codingPart({ ...base, state: "input-available" });

    expect(getCodingActivityLabelParts(updating)).toEqual([
      { kind: "text", text: "Updating draft pull request " },
      { kind: "subject", text: "#42" },
      { kind: "text", text: "…" },
    ]);
    expect(getCodingActivityLabel(updated)).toBe(
      "Updated draft pull request #42: Add coding tools",
    );
    expect(getCodingActivityLabel(created)).toBe("Opened draft pull request #42: Add coding tools");
    expect(getCodingActivityLabel(legacy)).toBe("Opened draft pull request #42: Add coding tools");
    expect(getCodingActivityLabel(pending)).toBe("Opening a draft pull request…");
  });

  it("labels the first push into an empty repository instead of a pull request", () => {
    const pushed = codingPart({
      type: "tool-SubmitDraftPullRequest",
      state: "output-available",
      toolCallId: "first-push",
      output: {
        status: "initialCommit",
        repository: "reintersect/app",
        branch: "main",
        url: "https://github.com/reintersect/app",
        headSha: "0123456789abcdef",
        commitsPushed: 2,
        note: "Pushed your work to main.",
      },
    });

    expect(getCodingActivityLabelParts(pushed)).toEqual([
      { kind: "text", text: "Pushed the first commit to " },
      { kind: "subject", text: "main" },
      { kind: "text", text: "." },
    ]);
    expect(getCodingActivityLabel(pushed)).not.toContain("pull request");
  });

  it("labels a pull request a reviewer marked ready without the draft wording", () => {
    const base = {
      type: "tool-SubmitDraftPullRequest",
      state: "output-available",
      toolCallId: "pr",
      output: { ...draftPullRequest, draft: false, state: "open", status: "updated" },
    };
    const updating = codingPart({ ...base, preliminary: true });
    const updated = codingPart(base);

    expect(getCodingActivityLabelParts(updating)).toEqual([
      { kind: "text", text: "Updating pull request " },
      { kind: "subject", text: "#42" },
      { kind: "text", text: "…" },
    ]);
    expect(getCodingActivityLabel(updated)).toBe("Updated pull request #42: Add coding tools");
  });

  it("labels a draft opened after the previous pull request closed", () => {
    const base = {
      type: "tool-SubmitDraftPullRequest",
      state: "output-available",
      toolCallId: "pr",
      output: {
        ...draftPullRequest,
        number: 43,
        state: "open",
        status: "recreated",
        previousNumber: 42,
      },
    };
    const opening = codingPart({ ...base, preliminary: true });
    const opened = codingPart(base);

    expect(getCodingActivityLabelParts(opening)).toEqual([
      { kind: "text", text: "Opening new draft pull request " },
      { kind: "subject", text: "#43" },
      { kind: "text", text: "…" },
    ]);
    expect(getCodingActivityLabel(opened)).toBe(
      "Opened new draft pull request #43: Add coding tools",
    );
  });

  it("reports an already configured workspace before reading the nested pull request", () => {
    const configured = codingPart({
      type: "tool-SubmitWorkspaceConfigurationPullRequest",
      state: "output-available",
      toolCallId: "configure",
      output: { status: "alreadyConfigured", repository: "reintersect/app" },
    });
    const updated = codingPart({
      type: "tool-SubmitWorkspaceConfigurationPullRequest",
      state: "output-available",
      toolCallId: "configure",
      output: {
        status: "updated",
        repository: "reintersect/app",
        pullRequest: draftPullRequest,
      },
    });

    expect(getCodingActivityLabel(configured)).toBe("Repository is already configured.");
    expect(getCodingActivityLabel(updated)).toBe(
      "Updated draft pull request #42: Add coding tools",
    );
  });

  it("names the tool action in a draft pull request failure", () => {
    const failed = codingPart({
      type: "tool-SubmitDraftPullRequest",
      state: "output-error",
      toolCallId: "pr",
      errorText: "GitHub rejected the request",
    });

    expect(getCodingActivityLabel(failed)).toBe("Couldn't open the draft pull request. Try again.");
  });

  it("resolves command output from the newest of the part and the live stream", () => {
    const finished: CommandOutput = {
      ...runningCommand,
      status: "completed",
      finishedAt: "2026-08-28T12:00:05.000Z",
      exitCode: 0,
    };
    const laterLive: CommandOutput = { ...runningCommand, totalBytes: 48, output: "Ready\n" };

    expect(resolveCommandOutput(undefined, runningCommand)).toBeUndefined();
    expect(resolveCommandOutput(finished, runningCommand)).toBe(finished);
    expect(resolveCommandOutput(runningCommand, finished)).toMatchObject({
      status: "completed",
      finishedAt: "2026-08-28T12:00:05.000Z",
      exitCode: 0,
    });
    expect(resolveCommandOutput(runningCommand, laterLive)).toMatchObject({
      status: "running",
      totalBytes: 48,
      output: "Ready\n",
    });
    expect(resolveCommandOutput(runningCommand, undefined)).toBe(runningCommand);
  });
});

const asyncSetup = {
  taskId: "task-setup",
  state: "running" as const,
  durationMilliseconds: 0,
  steps: [],
  warnings: [],
};

const setupTask = {
  id: "task-setup",
  state: "Running" as const,
  startedAt: Date.UTC(2026, 7, 28, 12, 0),
  summary: encodeRepositorySetupProgress({
    durationMilliseconds: 41_900,
    steps: [
      { command: "corepack enable", state: "completed", durationMilliseconds: 1200 },
      { command: "command -v 'node' >/dev/null && node --version", state: "completed" },
      { command: "pnpm install --frozen-lockfile", state: "running" },
    ],
  }),
};

describe("resolveRepositorySetup", () => {
  it("keeps the streamed inline setup while the tool call is still preliminary", () => {
    const streaming = {
      ...asyncSetup,
      durationMilliseconds: 4200,
      steps: [{ command: "pnpm install", output: "resolving…", state: "running" as const }],
    };

    expect(resolveRepositorySetup({ setup: streaming, settled: false, task: undefined })).toEqual({
      ...streaming,
    });
  });

  it("keeps an inline setup that already completed without any task row", () => {
    const inline = {
      ...asyncSetup,
      state: "completed" as const,
      durationMilliseconds: 41_900,
      warnings: ["The saved cache couldn't be restored, so setup ran without it."],
    };

    expect(resolveRepositorySetup({ setup: inline, settled: true, task: undefined })).toEqual({
      ...inline,
    });
  });

  it("renders nothing for an async setup until its task row is known", () => {
    expect(
      resolveRepositorySetup({ setup: asyncSetup, settled: true, task: undefined }),
    ).toBeUndefined();
    expect(
      resolveRepositorySetup({ setup: undefined, settled: true, task: setupTask }),
    ).toBeUndefined();
  });

  it("merges a running task's published steps and anchors the duration to its start", () => {
    const resolved = resolveRepositorySetup({
      setup: asyncSetup,
      settled: true,
      task: setupTask,
    });

    expect(resolved?.state).toBe("running");
    expect(resolved?.durationMilliseconds).toBe(41_900);
    expect(resolved?.startedAtMs).toBe(setupTask.startedAt);
    expect(resolved?.message).toBeUndefined();
    expect(resolved?.steps).toStrictEqual([
      {
        command: "corepack enable",
        output: "",
        state: "completed",
        durationMilliseconds: 1200,
      },
      {
        command: "command -v 'node' >/dev/null && node --version",
        output: "",
        state: "completed",
        durationMilliseconds: undefined,
      },
      {
        command: "pnpm install --frozen-lockfile",
        output: "",
        state: "running",
        durationMilliseconds: undefined,
      },
    ]);
  });

  it("settles a completed task on its recorded duration and outcome summary", () => {
    const resolved = resolveRepositorySetup({
      setup: asyncSetup,
      settled: true,
      task: {
        ...setupTask,
        state: "Completed",
        finishedAt: setupTask.startedAt + 136_200,
        summary: "12 setup steps completed in 2m 16s. Toolchain and dependencies are ready.",
      },
    });

    expect(resolved?.state).toBe("completed");
    expect(resolved?.durationMilliseconds).toBe(136_200);
    expect(resolved?.startedAtMs).toBeUndefined();
    expect(resolved?.steps).toStrictEqual([]);
    expect(resolved?.message).toBe(
      "12 setup steps completed in 2m 16s. Toolchain and dependencies are ready.",
    );
  });

  it("names the failing step and its output excerpt when the task failed", () => {
    const resolved = resolveRepositorySetup({
      setup: asyncSetup,
      settled: true,
      task: {
        ...setupTask,
        state: "Failed",
        finishedAt: setupTask.startedAt + 12_000,
        summary: 'Setup failed at step "pnpm install". Last output:\nENOENT lockfile\n',
      },
    });

    expect(resolved?.state).toBe("failed");
    expect(resolved?.durationMilliseconds).toBe(12_000);
    expect(resolved?.message).toContain("pnpm install");
    expect(resolved?.message).toContain("ENOENT lockfile");
  });

  it("reports a cancelled and a lost task honestly", () => {
    const terminal = (state: "Cancelled" | "Lost", summary: string) =>
      resolveRepositorySetup({
        setup: asyncSetup,
        settled: true,
        task: { ...setupTask, state, finishedAt: setupTask.startedAt + 900, summary },
      });

    expect(
      terminal("Cancelled", "Setup was interrupted when the turn was cancelled."),
    ).toMatchObject({
      state: "cancelled",
      durationMilliseconds: 900,
      message: "Setup was interrupted when the turn was cancelled.",
    });
    expect(terminal("Lost", "The setup job stopped unexpectedly.")).toMatchObject({
      state: "lost",
      message: "The setup job stopped unexpectedly.",
    });
  });
});

describe("browser activity", () => {
  const actionResult = {
    url: "http://127.0.0.1:5173/agents?tab=all",
    title: "Agents",
    snapshot: "",
    snapshotKind: "incremental",
    truncated: false,
    newConsoleMessages: [],
  };

  const browserPart = (
    name: string,
    input: Record<string, unknown>,
    output: unknown = actionResult,
  ) => ({
    running: codingPart({
      type: `tool-${name}`,
      state: "input-available",
      toolCallId: name,
      input,
    }),
    settled: codingPart({
      type: `tool-${name}`,
      state: "output-available",
      toolCallId: name,
      input,
      output,
    }),
  });

  const labels = (name: string, input: Record<string, unknown>, output?: unknown) => {
    const { running, settled } = browserPart(name, input, output);

    return [getCodingActivityLabel(running), getCodingActivityLabel(settled)];
  };

  it("names the page by host and path", () => {
    expect(labels("BrowserNavigate", { url: "http://127.0.0.1:5173/agents?tab=all" })).toEqual([
      "Opening 127.0.0.1:5173/agents…",
      "Opened 127.0.0.1:5173/agents.",
    ]);
    expect(labels("BrowserOpenPreview", { previewId: "p1", path: "/agents" })).toEqual([
      "Opening the preview at /agents…",
      "Opened 127.0.0.1:5173/agents.",
    ]);
    expect(labels("BrowserNavigateBack", {})).toEqual([
      "Going back…",
      "Went back to 127.0.0.1:5173/agents.",
    ]);
  });

  it("names the element an input step acted on", () => {
    expect(labels("BrowserClick", { ref: "e1", element: "Sign in" })).toEqual([
      "Clicking Sign in…",
      "Clicked Sign in.",
    ]);
    expect(labels("BrowserClick", { ref: "e1", element: "Row", doubleClick: true })).toEqual([
      "Double-clicking Row…",
      "Double-clicked Row.",
    ]);
    expect(labels("BrowserType", { ref: "e2", element: "Email", text: "a@b.c" })).toEqual([
      "Typing into Email…",
      "Typed into Email.",
    ]);
    expect(labels("BrowserHover", { ref: "e3", element: "Menu" })).toEqual([
      "Hovering over Menu…",
      "Hovered over Menu.",
    ]);
    expect(labels("BrowserSelectOption", { ref: "e4", element: "Plan", values: ["pro"] })).toEqual([
      "Choosing an option in Plan…",
      "Chose an option in Plan.",
    ]);
    expect(labels("BrowserPressKey", { key: "Enter" })).toEqual([
      "Pressing Enter…",
      "Pressed Enter.",
    ]);
    expect(labels("BrowserFillForm", { fields: [{}, {}, {}] })).toEqual([
      "Filling in 3 fields…",
      "Filled in 3 fields.",
    ]);
    expect(
      labels("BrowserDrag", {
        startRef: "e5",
        startElement: "Card",
        endRef: "e6",
        endElement: "Done",
      }),
    ).toEqual(["Dragging Card to Done…", "Dragged Card to Done."]);
    expect(labels("BrowserHandleDialog", { accept: false })).toEqual([
      "Dismissing the dialog…",
      "Dismissed the dialog.",
    ]);
  });

  it("keeps the subject apart from the sentence", () => {
    const { settled } = browserPart("BrowserClick", { ref: "e1", element: "Sign in" });

    expect(getCodingActivityLabelParts(settled)).toEqual([
      { text: "Clicked ", kind: "text" },
      { text: "Sign in", kind: "subject" },
      { text: ".", kind: "text" },
    ]);
  });

  it("truncates long subjects", () => {
    const element = "A very long accessible name that goes on well past the subject limit";
    const [, settled] = labels("BrowserClick", { ref: "e1", element });

    expect(settled).toBe("Clicked A very long accessible name that goes on well p…");
  });

  it("reads the page and reports what a search found", () => {
    expect(labels("BrowserSnapshot", {})).toEqual(["Reading the page…", "Read the page."]);
    expect(
      labels("BrowserFind", { text: "Sign in", match: "text" }, { matches: [], count: 2 }),
    ).toEqual(["Finding “Sign in” on the page…", "Found 2 matches for “Sign in”."]);
    expect(labels("BrowserFind", { text: "Gone" }, { matches: [], count: 0 })[1]).toBe(
      "No matches for “Gone”.",
    );
    expect(labels("BrowserWaitFor", { until: "textVisible", text: "Saved" })).toEqual([
      "Waiting for “Saved”…",
      "Waited for “Saved”.",
    ]);
    expect(labels("BrowserWaitFor", { until: "textGone", text: "Loading" })[1]).toBe(
      "Waited for “Loading” to disappear.",
    );
    expect(labels("BrowserWaitFor", { until: "time", seconds: 2 })[1]).toBe("Waited 2 seconds.");
  });

  it("counts screenshots from the published files", () => {
    const file = {
      name: "agents",
      attachmentId: "s1",
      fileName: "agents.png",
      mimeType: "image/png",
      fileSize: 1024,
    };
    const shot = { files: [file], url: actionResult.url, width: 1280, height: 800 };

    expect(labels("BrowserScreenshot", {}, shot)).toEqual([
      "Taking a screenshot…",
      "Took a screenshot.",
    ]);
    expect(labels("BrowserScreenshot", { fullPage: true }, shot)[1]).toBe(
      "Took a full-page screenshot.",
    );
    expect(labels("BrowserScreenshot", { ref: "e9", element: "Header" }, shot)[1]).toBe(
      "Took a screenshot of Header.",
    );
    expect(labels("BrowserScreenshot", {}, { ...shot, files: [file, file] })[1]).toBe(
      "Took 2 screenshots.",
    );
  });

  it("reports console and network reads with their counts", () => {
    expect(
      labels("BrowserConsoleMessages", { level: "error", all: false }, { messages: [], count: 2 }),
    ).toEqual(["Reading the console…", "Read 2 console errors."]);
    expect(
      labels("BrowserConsoleMessages", { level: "error" }, { messages: [], count: 0 })[1],
    ).toBe("No console errors.");
    expect(
      labels("BrowserNetworkRequests", { filter: "/api" }, { requests: [], count: 3 })[1],
    ).toBe("Listed 3 network requests matching “/api”.");
    expect(labels("BrowserNetworkRequest", { index: 3, part: "responseBody" }, {})).toEqual([
      "Inspecting request #3…",
      "Read the response body of request #3.",
    ]);
  });

  it("describes page settings, tabs, and scripts", () => {
    expect(labels("BrowserResize", { width: 390, height: 844 })[1]).toBe(
      "Resized the browser to 390×844.",
    );
    expect(labels("BrowserEmulateMedia", { colorScheme: "dark" })[1]).toBe(
      "Emulated dark color scheme.",
    );
    expect(labels("BrowserEvaluate", { function: "() => 1" })[1]).toBe(
      "Ran JavaScript on the page.",
    );
    expect(labels("BrowserTabs", { action: "select", index: 1 }, { tabs: [], current: 1 })[1]).toBe(
      "Switched to tab 2.",
    );
    expect(labels("BrowserClose", {}, { closed: true, tabs: [] })[1]).toBe("Closed the browser.");
    expect(labels("EvalPlaywrightScript", { script: "async () => 1" })).toEqual([
      "Running a Playwright script…",
      "Ran a Playwright script.",
    ]);
    expect(labels("RunPlaywrightScript", { filePath: "e2e/check.ts" })).toEqual([
      "Running Playwright script e2e/check.ts…",
      "Ran Playwright script e2e/check.ts.",
    ]);
  });

  it("explains browser failures and declines with the element", () => {
    const input = { ref: "e12", element: "Sign in" };
    const failed = (code: string, name = "BrowserClick") =>
      codingPart({
        type: `tool-${name}`,
        state: "output-error",
        toolCallId: "failed",
        input,
        errorText: structuredError({ code, message: "Playwright said no." }),
      });
    const declined = codingPart({
      type: "tool-BrowserClick",
      state: "output-denied",
      toolCallId: "declined",
      input,
    });

    expect(getCodingActivityLabel(failed("BROWSER_FAILED"))).toBe(
      "Couldn't click “Sign in”. The browser could not complete the step.",
    );
    expect(getCodingActivityLabel(failed("BROWSER_UNAVAILABLE", "BrowserSnapshot"))).toBe(
      "Couldn't read the page. The browser isn't available in this sandbox yet. Try again.",
    );
    expect(getCodingActivityLabel(failed("SCRIPT_FAILED", "EvalPlaywrightScript"))).toBe(
      "Couldn't run a Playwright script. The Playwright script threw.",
    );
    expect(getCodingActivityLabel(declined)).toBe("You declined to click “Sign in”.");
  });

  it("picks an icon for every browser tool and keeps the steps visible", () => {
    expect(getCodingActivityIcon("BrowserNavigate")).toEqual({ type: "globe" });
    expect(getCodingActivityIcon("BrowserClick")).toEqual({ type: "pointer" });
    expect(getCodingActivityIcon("BrowserScreenshot")).toEqual({ type: "camera" });
    expect(getCodingActivityIcon("BrowserSnapshot")).toEqual({ type: "bookOpen" });
    expect(getCodingActivityIcon("EvalPlaywrightScript")).toEqual({ type: "terminal" });
    expect(isHiddenCodingTool(browserPart("BrowserClick", {}).settled)).toBe(false);
  });
});

const codingPreview = (value: CodingToolPart) =>
  codingPart(previewOf(value as unknown as ChainPart));

const SHOWCASE_PARTS = [
  ...codingShowcaseGroups.flatMap(({ title, items }) =>
    items.map(({ label, part: showcasePart }) => ({
      name: `${title}: ${label}`,
      part: showcasePart,
    })),
  ),
  ...codingChainParts.map((chainPart) => ({ name: `Chain: ${chainPart.type}`, part: chainPart })),
  { name: "Command controls", part: commandControlsPart },
  { name: "Live setup", part: liveSetupPart },
];

describe("coding previews", () => {
  it.each(SHOWCASE_PARTS)("labels $name identically from its preview", ({ part: full }) => {
    expect(getCodingActivityLabelParts(codingPreview(full))).toEqual(
      getCodingActivityLabelParts(full),
    );
  });

  it("reads a structured failure's timeout from its message, never its raw context", () => {
    const failure = (message: string) =>
      codingPart({
        type: "tool-CommitChanges",
        state: "output-error",
        toolCallId: `commit-${message}`,
        errorText: JSON.stringify({
          error: { code: "COMMIT_FAILED", message, context: "hook timed out after 30s" },
        }),
      });

    expect(getCodingActivityLabel(failure("The pre-commit hook failed."))).toBe(
      getCodingActivityLabel(codingPreview(failure("The pre-commit hook failed."))),
    );
    expect(getCodingActivityLabel(failure("The pre-commit hook failed."))).not.toContain(
      "Timed out",
    );
    expect(getCodingActivityLabel(failure("The pre-commit hook timed out."))).toContain(
      "Timed out",
    );
  });
});

describe("partial coding outputs", () => {
  it("keeps file identities while skipping unfinished entries", () => {
    const output = getFileChangeOutput(
      codingPart({
        type: "tool-EditFile",
        state: "output-available",
        toolCallId: "edit",
        output: {
          summary: "Editing",
          changes: [undefined, {}, { path: "src/a.ts", status: "modified", patch: undefined }],
        },
      }),
    );

    expect(output?.changes).toEqual([{ path: "src/a.ts", status: "modified", patch: undefined }]);
  });

  it("only forwards command chunks with content and a cursor", () => {
    const output = getCommandOutput(
      codingPart({
        type: "tool-RunCommand",
        state: "output-available",
        toolCallId: "command",
        output: {
          commandId: "command",
          command: "pwd",
          status: "running",
          startedAt: "2026-10-05T00:00:00Z",
          outputChunks: [
            undefined,
            {},
            { cursor: 1, stream: "Stdout" },
            { cursor: 2, stream: "Stdout", content: "/repo" },
          ],
        },
      }),
    );

    expect(output?.outputChunks).toEqual([{ cursor: 2, stream: "Stdout", content: "/repo" }]);
  });

  it("does not announce checks or reviews before their counts arrive", () => {
    const output = getPullRequestStatusOutput(
      codingPart({
        type: "tool-CheckPullRequest",
        state: "output-available",
        toolCallId: "pr",
        output: { number: 1, url: "https://github.com/org/repo/pull/1", checks: {}, reviews: {} },
      }),
    );

    expect(output).toBeDefined();
    if (!output) throw new Error("expected partial pull request");

    expect(describePullRequestChecks(output)).toBe("");
    expect(describePullRequestReviews(output)).toBe("");
  });

  it("keeps available setup steps without requiring warnings or output", () => {
    const setup = {
      taskId: "task",
      state: "running" as const,
      steps: [undefined, {}, { command: "pnpm install" }],
    };

    expect(resolveRepositorySetup({ setup, settled: false, task: undefined })?.steps).toEqual([
      { command: "pnpm install", output: "" },
    ]);
    expect(
      resolveRepositorySetup({
        setup,
        settled: true,
        task: { id: "task", state: "Running", startedAt: 1 },
      })?.warnings,
    ).toEqual([]);
  });
});
