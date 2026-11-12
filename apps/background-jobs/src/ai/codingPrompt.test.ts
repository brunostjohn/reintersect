import { describe, expect, it } from "vitest";
import { SANDBOX_IMAGE_MANIFEST } from "#services/codingSandboxImage";
import {
  WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
  workspaceConfigurationApprovalQuestion,
} from "#services/codingWorkspaceConfigurationPullRequest";
import { CODING_AGENT_PROMPT, CODING_GITHUB_ACCESS_PROMPT } from "./codingPrompt";
import { HARNESS_SANDBOX_SECTION } from "./prompts";

describe("CODING_AGENT_PROMPT", () => {
  it("explains separate PRs, clean default-branch ancestry, and returning to an older PR", () => {
    for (const prompt of [CODING_AGENT_PROMPT, HARNESS_SANDBOX_SECTION]) {
      const flattened = prompt.replace(/`/g, "").replace(/\s+/g, " ");

      expect(flattened).toContain("startNewBranch: true and a fresh branchName");
      expect(flattened).toContain("Earlier PRs stay open");
      expect(flattened).toContain("chat tracks the current PR for each repository");
      expect(flattened).toMatch(/older (?:PR's number|one with its number)/);
      expect(flattened).toMatch(/when the (?:person|user) asks/);
      expect(flattened).toContain("latest default branch, not the previous PR's commits");
      expect(flattened).toContain("foreground commands");
    }
  });

  it("explains independent repositories and explicit Git and PR targets in one chat", () => {
    for (const prompt of [CODING_AGENT_PROMPT, HARNESS_SANDBOX_SECTION]) {
      const flattened = prompt.replace(/`/g, "").replace(/\s+/g, " ");

      expect(flattened).toContain(
        "One chat can work in multiple repositories, each with its own checkout, branch, and PR",
      );
      expect(flattened).toContain("Open each repository separately");
      expect(flattened).toContain(
        "pass its repositoryId or workDir to Git and pull request tools when several are open",
      );
      expect(flattened).toContain("Starting a new branch affects only the selected repository");
      expect(flattened).toContain("the others keep their current branches and PRs");
    }
  });

  it("describes the baked sandbox image and its headless browser", () => {
    const flattened = CODING_AGENT_PROMPT.replace(/\s+/g, " ");

    expect(flattened).toContain("## Your sandbox");
    expect(flattened).toContain(`Playwright ${SANDBOX_IMAGE_MANIFEST.playwright.version}`);
    expect(flattened).toContain(`\`${SANDBOX_IMAGE_MANIFEST.playwright.packagePath}\``);
    expect(flattened).toContain(`\`${SANDBOX_IMAGE_MANIFEST.playwright.browsersPath}\``);
    expect(flattened).toContain("Docker Engine and `docker compose` are present");
    expect(flattened).toContain("then BrowserScreenshot only to check visuals");
    expect(flattened).not.toContain("CaptureScreenshot");
    expect(flattened).not.toContain("Check which utilities are available");
  });

  it("tells the agent to bind dev servers to all interfaces", () => {
    const flattened = CODING_AGENT_PROMPT.replace(/\s+/g, " ");

    expect(flattened).toContain(
      "Bind every dev server to all interfaces with an explicit port: `--host 0.0.0.0 --port N` for Vite and Astro",
    );
    expect(flattened).toContain("`storybook dev --ci --host 0.0.0.0 --port N`");
    expect(flattened).toContain("`python3 -m http.server N --bind 0.0.0.0`");
    expect(flattened).toContain(
      "A server bound to `localhost` may listen on `::1` only, while the sandbox browser and the preview gateway connect to `127.0.0.1`",
    );
  });

  it("opens repositories asynchronously and waits on the setup task", () => {
    const flattened = CODING_AGENT_PROMPT.replace(/\s+/g, " ");

    expect(flattened).toContain("For repository work, always begin with OpenRepository");
    expect(flattened).toContain('the result carries setup.taskId and setup.state ("running"');
    expect(flattened).toContain(
      "Before any command that needs the repository toolchain, call AwaitTasks",
    );
    expect(flattened).toContain("Pass async: false only when you cannot do anything useful");
    expect(flattened).toContain("it reuses the checkout and reruns setup");
  });

  it("explains the RunCommand wait and its background handoff", () => {
    const flattened = CODING_AGENT_PROMPT.replace(/\s+/g, " ");

    expect(flattened).toContain(
      "RunCommand waits up to `waitMilliseconds` (default 60 seconds, at most 600000 milliseconds)",
    );
    expect(flattened).toContain(
      "A command still running when the wait elapses keeps running in the background exactly like a StartCommand",
    );
    expect(flattened).toContain(
      "Use StartCommand for servers and watchers that are not meant to exit",
    );
    expect(flattened).toContain(
      "any command still running when its RunCommand wait or your turn ends",
    );
    expect(CODING_AGENT_PROMPT).not.toContain("WaitCommand");
  });

  it("explains background tasks, continuations, and interactive commands", () => {
    const flattened = CODING_AGENT_PROMPT.replace(/\s+/g, " ");

    expect(flattened).toContain("Tasks are the background work the sandbox owns");
    expect(flattened).toContain("Use CheckTasks sparingly, at most once before a decision");
    expect(flattened).toContain("one system message per task");
    expect(flattened).toContain("default bound 120 seconds, at most 600000 milliseconds");
    expect(flattened).toContain('the "Running tasks" block lists the ids still worth awaiting');
    expect(flattened).toContain(
      "Pass `interactive: true` on RunCommand or StartCommand when a program needs a terminal",
    );
  });

  it("names no retired platform, vendor, or path concept", () => {
    expect(CODING_AGENT_PROMPT).not.toContain("Composio");
    expect(CODING_AGENT_PROMPT).not.toContain("/vercel");
    expect(CODING_AGENT_PROMPT).not.toContain("symlink");
  });

  it("names the document converters baked into the sandbox", () => {
    for (const tool of [
      "pdftotext",
      "soffice --headless",
      "LibreOffice",
      "pandoc",
      "python-docx",
    ]) {
      expect(CODING_AGENT_PROMPT).toContain(tool);
    }
  });

  it("routes standalone file work without repository setup and limits tests to relevant cases", () => {
    expect(CODING_AGENT_PROMPT).toContain("No GitHub connection is needed");
    expect(CODING_AGENT_PROMPT).toContain(
      "Standalone output files are instead preserved through PublishFiles",
    );
    expect(CODING_AGENT_PROMPT).toContain("smallest relevant test files or named cases first");
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain(
      'inside FileGallery. A published video (`mp4`, `mov`, `webm`) renders with `<Video assetId="<attachmentId>" />` instead, optionally with `start`',
    );
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain(
      'its moments are cited with `<AssetRef assetId="<attachmentId>" time="83" />`',
    );
    expect(CODING_AGENT_PROMPT).not.toContain("<VideoMoment");
    expect(CODING_AGENT_PROMPT).toContain("Avoid bare `pnpm test`");
  });
  it("uses the available package manager without forcing a Corepack download", () => {
    expect(CODING_AGENT_PROMPT).toContain(
      "Use the package-manager command already available on PATH",
    );
    expect(CODING_AGENT_PROMPT).toContain("let the repository's `packageManager`");
    expect(CODING_AGENT_PROMPT).toContain("field select the pinned version");
    expect(CODING_AGENT_PROMPT).toContain("Use repository scripts and");
    expect(CODING_AGENT_PROMPT).toContain("do not rewrite an `npx`, `bunx`, or other documented");
    expect(CODING_AGENT_PROMPT).not.toContain("corepack <manager>@<version> <arguments>");
  });

  it("uses clone configuration and requires approval for a separate missing-config pull request", () => {
    expect(CODING_AGENT_PROMPT).toContain(
      "Use the cloned checkout and its repository configuration as the setup source of truth",
    );
    expect(CODING_AGENT_PROMPT).toContain("never bypass, replace, or weaken that configuration");
    expect(CODING_AGENT_PROMPT).toContain("opens a new draft for the new commits");
    expect(CODING_AGENT_PROMPT).toContain("if `reintersect.toml` is");
    expect(CODING_AGENT_PROMPT).toContain(
      "missing, offer to add it in a separate configuration pull request",
    );
    expect(CODING_AGENT_PROMPT).toContain("Wait for the user's affirmative approval");
    expect(CODING_AGENT_PROMPT).toContain("before opening the separate");
    expect(CODING_AGENT_PROMPT).toContain("pull request, and keep it distinct");
    expect(CODING_AGENT_PROMPT).toContain("workspace initialization commands");
    expect(CODING_AGENT_PROMPT).toContain("Skip the offer when configuration would provide no");
  });

  it("routes every configuration approval through one exact multiChoice prompt", () => {
    expect(CODING_AGENT_PROMPT).toContain(
      "Approval always happens through one `multiChoice` prompt, never through prose",
    );
    expect(CODING_AGENT_PROMPT).toContain(
      workspaceConfigurationApprovalQuestion("<owner>/<repository>"),
    );
    expect(CODING_AGENT_PROMPT).toContain(
      `one reply that is exactly\n\`${WORKSPACE_CONFIGURATION_APPROVAL_REPLY}\``,
    );
    expect(CODING_AGENT_PROMPT).toContain("one reply that\nis exactly `Not now`");
    expect(CODING_AGENT_PROMPT).toContain(
      `only after the user\nselects \`${WORKSPACE_CONFIGURATION_APPROVAL_REPLY}\` in the current turn`,
    );
    expect(CODING_AGENT_PROMPT).toContain("the tool rejects any\ncall without that recorded");
    expect(CODING_AGENT_PROMPT).toContain(
      "never open a task repository or unrelated task pull request",
    );
    expect(CODING_AGENT_PROMPT).toContain("accepts a structured object, not TOML source");
    expect(CODING_AGENT_PROMPT).toContain("repository-native version pins");
    expect(CODING_AGENT_PROMPT).toContain("use `node_modules/.pnpm`");
    expect(CODING_AGENT_PROMPT).toContain("never a global package-manager store");
    expect(CODING_AGENT_PROMPT).toContain("correct only the reported field paths");
  });

  it("checks for Context7 only when docs help and offers setup at most once", () => {
    expect(CODING_AGENT_PROMPT).toContain("materially help the task");
    expect(CODING_AGENT_PROMPT).toContain("`CheckConnections` for the `context7_mcp` toolkit");
    expect(CODING_AGENT_PROMPT).toContain("at most once per conversation");
    expect(CODING_AGENT_PROMPT).toContain("never re-offer it after a decline");
    expect(CODING_AGENT_PROMPT).not.toContain("At the start of every turn");
    expect(CODING_AGENT_PROMPT).toContain("`CONTEXT7_MCP_RESOLVE_LIBRARY_ID`");
    expect(CODING_AGENT_PROMPT).toContain("`CONTEXT7_MCP_QUERY_DOCS`");
    expect(CODING_AGENT_PROMPT.indexOf("CONTEXT7_MCP_RESOLVE_LIBRARY_ID")).toBeLessThan(
      CODING_AGENT_PROMPT.indexOf("CONTEXT7_MCP_QUERY_DOCS"),
    );
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain(
      "run its tools with `ExecuteConnectorTools`",
    );
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain("as the `tool_slug`");
    expect(CODING_AGENT_PROMPT).toContain("`GetConnectorToolSchemas`");
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain(
      "what you already know or the connector web search",
    );
    expect(CODING_AGENT_PROMPT).toContain("continue without Context7 if the user declines");
  });

  it("routes mounted attachments through ReadFile at their mounted path", () => {
    const flattened = CODING_AGENT_PROMPT.replace(/\s+/g, " ");

    expect(flattened).toContain(
      "Read attachments with `ReadFile` using the exact mounted or `/reintersect/attachments/` path;",
    );
    expect(flattened).toContain("images and PDFs reach you natively when the model supports them");
    expect(flattened).toContain("`content` field is empty by design");
    expect(flattened).toContain(
      "Do not expose sandbox paths, object keys, signed URLs, or credentials to the user",
    );
    expect(CODING_AGENT_PROMPT).not.toContain("Read those paths directly");
  });

  it("describes the attachments folder, its sidecars, page images, and the output folder", () => {
    const flattened = CODING_AGENT_PROMPT.replace(/\s+/g, " ");

    expect(flattened).toContain(
      "also appears in `/reintersect/attachments/` under its original name",
    );
    expect(flattened).toContain(
      "`<name>.txt` beside it holds that text with `[page N]`, `[sheet X]`, `[slide N]`, `[section X]`, or `[moment m:ss]` markers",
    );
    expect(flattened).toContain(
      "`/reintersect/references/` holds a plain-text copy of each web page shared in the post",
    );
    expect(flattened).toContain('the manifest lists them as entries with `kind: "reference"`');
    expect(flattened).toContain("`/reintersect/attachments/manifest.json` lists every file");
    expect(flattened).toContain("call `DownloadAsset` with `withPages: true`");
    expect(flattened).toContain("Write deliverables under `/reintersect/out`");
    expect(flattened).toContain("call `PublishFiles` before completing the turn");
  });

  it("names one coding workspace root and keeps it out of authored content", () => {
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain(
      "The sandbox root is `/reintersect/sandbox` and is the real working directory.",
    );
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain(
      "Do not embed the sandbox root in command-authored source, fixtures, patches, heredocs, SQL, or snapshots.",
    );
  });

  it("resolves paths and working directories without a repository ID", () => {
    expect(CODING_AGENT_PROMPT).toContain("nothing takes a");
    expect(CODING_AGENT_PROMPT).toContain("only open repository");
    expect(CODING_AGENT_PROMPT).toContain("workDir");
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain(
      "Git and pull request tools take `repositoryId` only when more than one repository is open",
    );
  });

  it("replays every logical commit into the draft pull request", () => {
    expect(CODING_AGENT_PROMPT).toContain("Use Conventional Commits. Commit in logical units;");
    expect(CODING_AGENT_PROMPT).toContain(
      "every local commit\nreaches the draft pull request as its own commit",
    );
  });

  it("writes todos only after the repository is open and inspected", () => {
    expect(CODING_AGENT_PROMPT).toContain(
      "relevant implementation before editing. Only then write the todo list with SetTodos",
    );
    expect(CODING_AGENT_PROMPT).toContain("before `OpenRepository` has finished");
    expect(CODING_AGENT_PROMPT).toContain("name the file or command it changes");
  });

  it("batches edits, reviews the branch diff, and follows the pull request", () => {
    expect(CODING_AGENT_PROMPT).toContain("`EditFile` applies a list of");
    expect(CODING_AGENT_PROMPT).toContain("into a single call with one `expectedHash`");
    expect(CODING_AGENT_PROMPT).toContain('`GitDiff` with `mode: "branch"`');
    expect(CODING_AGENT_PROMPT).toContain("Read `keyLines` and the first");
    expect(CODING_AGENT_PROMPT).toContain("use `CheckPullRequest` to read check runs");
    expect(CODING_AGENT_PROMPT).toContain("Use `GetWorkStatus` for one snapshot");
    expect(CODING_AGENT_PROMPT.replace(/\s+/g, " ")).toContain(
      "A SETUP_FAILED result (sync) or a failed setup task",
    );
    expect(CODING_AGENT_PROMPT).toContain("`ListFiles` skips `.git`, `node_modules`");
    expect(CODING_AGENT_PROMPT).toContain("check the collected file count");
    expect(CODING_AGENT_PROMPT).not.toContain("ApplyPatch");
  });

  it("keeps pull request inspection static and leaves gh access to the credential section", () => {
    expect(CODING_AGENT_PROMPT).toContain(
      "pass `pullRequestNumber` to inspect any other pull request",
    );
    expect(CODING_AGENT_PROMPT).toContain("use the sandbox gh");
    expect(CODING_AGENT_PROMPT).not.toContain("GitHub access from the sandbox");
  });

  it("uses structured recovery and reads command logs only when needed", () => {
    expect(CODING_AGENT_PROMPT).toContain("stable code, hashes, matching");
    expect(CODING_AGENT_PROMPT).toContain("never repeat an\nidentical request");
    expect(CODING_AGENT_PROMPT).toContain("results describe only that tool\ninvocation");
    expect(CODING_AGENT_PROMPT).toContain("Use `GitDiff`");
    expect(CODING_AGENT_PROMPT).toContain("Use `ReadCommandOutput`");
    expect(CODING_AGENT_PROMPT).toContain("head, tail, and first diagnostic");
  });
});

describe("CODING_GITHUB_ACCESS_PROMPT", () => {
  it("routes sandbox GitHub reads through gh and keeps publication on the managed tools", () => {
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("GitHub access from the sandbox");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain(
      "`RunCommand` can use this credential without\n`OpenRepository`",
    );
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("target the repository explicitly with");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("`--repo owner/name`");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain(
      "When the user asks only to inspect GitHub checks, runs, logs, statuses, annotations",
    );
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain(
      "do not call `ListRepositories` or\n`OpenRepository` as a prerequisite",
    );
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain(
      "Use gh directly, even when the Git repository tools report\nGitHub unavailable",
    );
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain(
      "Do not search for or invoke connected GitHub tools for these reads",
    );
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain(
      "does not replace the required\n`CheckPullRequest` follow-up",
    );
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("`gh run view <run-id> --log-failed`");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("Actions logs can be very long");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain(
      "Do not load a complete log into the model context by default",
    );
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("targeted `rg` or `grep`");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("`head`, `tail`");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("inspect bounded sections");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain(
      "only read the full log when the bounded evidence",
    );
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("`gh pr view <number> --comments`");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("never run `gh pr create`");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("Never print, echo, or persist `GH_TOKEN`");
    expect(CODING_GITHUB_ACCESS_PROMPT.replace(/\s+/g, " ")).toContain(
      "The credential cannot push, so publication stays on `SubmitDraftPullRequest`",
    );
  });

  it("describes the credential scope that the mint actually grants", () => {
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("read-only across");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("scoped to those repositories");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("It can never push or\nmerge");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("forbidden by instruction");
  });

  it("falls back to the connected tools when the credential is missing", () => {
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("authentication error");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("unavailable for this turn");
    expect(CODING_GITHUB_ACCESS_PROMPT).toContain("use the connected GitHub");
  });
});
