import { execFileSync } from "node:child_process";
import { appendFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertGitSha, gitDiffSpec } from "./sdk-release-git.mjs";

// Flags pull requests that add, remove or remap a keyboard shortcut, so the
// people who keep track of how to move around the product hear about every
// change without reading each diff.

const MODIFIER_NAMES = "Mod|Meta|Control|Ctrl|Alt|Option|Shift|Cmd|Command";
const QUOTE = "[\"'`]";
const COMBO = `(?:${MODIFIER_NAMES})\\+[^"'\`\\s]+`;

// A diff line counts as a shortcut change when it registers a hotkey, names a
// key combination, or renders one for people to read. Imports, analytics
// labels and prose that merely mentions the word "shortcut" stay out.
const SHORTCUT_LINE_PATTERNS = [
  // createHotkey("Mod+K", ...), createHotkeyAttachment(...), createHotkeysAttachment([...])
  String.raw`\bcreateHotkeys?(?:Attachment)?\s*\(`,
  // { hotkey: "Escape", callback }
  String.raw`\bhotkey\s*:\s*${QUOTE}`,
  // "Mod+K", "Alt+ArrowUp Alt+ArrowDown", 'Meta+K Control+K'
  `${QUOTE}${COMBO}(?:\\s+${COMBO})*${QUOTE}`,
  // aria-keyshortcuts="Shift+N" or aria-keyshortcuts={...}
  String.raw`\baria-keyshortcuts\s*=`,
  // <Shortcut ctrl keys="`" />
  String.raw`<Shortcut\b`,
  // shortcut: "Mod+,"  /  shortcut: { ctrl: true, keys: "`" }
  String.raw`\bshortcut\s*:\s*(?:${QUOTE}|\{)`,
  // keys: "`"  /  keys="k"
  String.raw`\bkeys\s*[:=]\s*${QUOTE}`,
  // formatForDisplay("Mod+Enter")
  String.raw`\bformatForDisplay\s*\(\s*${QUOTE}`,
  // event.key === "/"  (a single printable key, so Escape, Enter and Space handlers stay out)
  String.raw`\.key\s*[!=]==?\s*["'][^"'\\ ]["']`,
  // Electron menu accelerators
  String.raw`\baccelerator\s*:`,
  // SwiftUI .keyboardShortcut("k", modifiers: .command)
  String.raw`\.keyboardShortcut\s*\(`,
];

const SHORTCUT_LINE_PATTERN = new RegExp(SHORTCUT_LINE_PATTERNS.join("|"), "u");

// Git's -G prefilter keeps the diff small before the precise matcher runs. It
// is a POSIX extended regex, so it stays broad and simple.
export const GIT_PREFILTER_PATTERN = [
  "createHotkey",
  "hotkey:",
  "[Ss]hortcut",
  "keys[:=]",
  "formatForDisplay",
  "accelerator:",
  "keyboardShortcut",
  "\\.key *[!=]=",
  `(${MODIFIER_NAMES})\\+`,
].join("|");

const EXCLUDED_PATHSPECS = [
  ":(exclude).github/**",
  ":(exclude).agents/**",
  ":(exclude)docs/**",
  ":(exclude)**/e2e/**",
  ":(exclude)**/__snapshots__/**",
  ":(exclude)**/__fixtures__/**",
  ":(exclude)**/fixtures/**",
  ":(exclude)*.md",
  ":(exclude)*.mdx",
  ":(exclude)*.snap",
  ":(exclude)*.lock",
  ":(exclude)pnpm-lock.yaml",
];

const MAX_FILES_IN_SUMMARY = 20;
const MAX_LINES_PER_FILE = 24;

const fail = (message) => {
  throw new Error(message);
};

const runCommand = ({ command, args, cwd }) => {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: "utf8",
      // A squash of a long-lived branch can touch thousands of files; -U0 and
      // the -G prefilter keep the diff small, but leave headroom anyway.
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    return fail(`${command} ${args[0] ?? "command"} failed.`);
  }
};

export const isShortcutLine = (line) => SHORTCUT_LINE_PATTERN.test(line);

const isTestOnlyPath = (path) =>
  /(?:^|\/)(?:__fixtures__|__tests__|__snapshots__|e2e|fixtures|test|tests)(?:\/|$)/u.test(path) ||
  /\.(?:bench|spec|stories|test)\.[^/]+$/u.test(path) ||
  /(?:^|\/)[^/]*fixtures?\.[^/]+$/iu.test(path) ||
  /(?:^|\/)vitest\.config\.[^/]+$/u.test(path);

export const isWatchedPath = (path) =>
  !(
    isTestOnlyPath(path) ||
    /^(?:\.github|\.agents|docs)\//u.test(path) ||
    /\.(?:md|mdx|snap|lock)$/u.test(path)
  ) && path !== "pnpm-lock.yaml";

// With --no-renames both sides of "diff --git a/<path> b/<path>" name the same
// file, which also covers added and deleted files whose "---" or "+++" line
// is /dev/null. Paths git had to quote are skipped.
const parseDiffHeaderPath = (line) => {
  const rest = line.slice("diff --git a/".length);
  const length = (rest.length - " b/".length) / 2;
  if (!Number.isInteger(length) || length <= 0) return null;
  const path = rest.slice(0, length);
  return rest.slice(length) === ` b/${path}` ? path : null;
};

// Every content line in a unified diff carries a prefix character, so a line
// that starts with "diff --git " always opens the next file.
const DIFF_FILE_BOUNDARY = /^(?=diff --git )/mu;

const isChangedLine = (line) =>
  (line.startsWith("+") && !line.startsWith("+++ ")) ||
  (line.startsWith("-") && !line.startsWith("--- "));

const stripPrefix = (line) => line.slice(1).trimEnd();

const parseFileChunk = (chunk) => {
  const [header, ...lines] = chunk.split("\n");
  const path = parseDiffHeaderPath(header);
  if (path === null || !isWatchedPath(path)) return null;
  const changed = lines.filter((line) => isChangedLine(line) && isShortcutLine(line.slice(1)));
  if (changed.length === 0) return null;
  return {
    path,
    added: changed.filter((line) => line.startsWith("+")).map(stripPrefix),
    removed: changed.filter((line) => line.startsWith("-")).map(stripPrefix),
  };
};

// Walks a unified diff and keeps the added and removed lines that look like
// shortcut definitions, grouped by file in diff order.
export const parseShortcutDiff = (diff) =>
  diff
    .split(DIFF_FILE_BOUNDARY)
    .filter((chunk) => chunk.startsWith("diff --git "))
    .map(parseFileChunk)
    .filter((file) => file !== null);

export const analyzeShortcutChanges = ({
  baseSha,
  headSha,
  mode = "pr",
  cwd = process.cwd(),
  run = runCommand,
}) => {
  const diffSpec = gitDiffSpec({ baseSha, headSha, mode });
  for (const sha of [baseSha, headSha]) {
    run({ command: "git", args: ["cat-file", "-e", `${sha}^{commit}`], cwd });
  }
  const diff = run({
    command: "git",
    args: [
      "diff",
      "--no-renames",
      "--no-color",
      "--unified=0",
      `-G${GIT_PREFILTER_PATTERN}`,
      diffSpec,
      "--",
      ".",
      ...EXCLUDED_PATHSPECS,
    ],
    cwd,
  });
  const files = parseShortcutDiff(diff);
  return { changed: files.length > 0, files };
};

const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const fence = (lines, sign) => lines.slice(0, MAX_LINES_PER_FILE).map((line) => `${sign}${line}`);

export const renderShortcutSummary = ({ files }) => {
  if (files.length === 0) return "No keyboard shortcut definitions changed.";
  const shown = files.slice(0, MAX_FILES_IN_SUMMARY);
  const sections = shown.map(({ path, added, removed }) => {
    const body = [...fence(removed, "-"), ...fence(added, "+")];
    const hidden = removed.length + added.length - body.length;
    const tail = hidden > 0 ? [`… ${plural(hidden, "more line")}`] : [];
    return [`**\`${path}\`**`, "", "```diff", ...body, ...tail, "```"].join("\n");
  });
  const rest = files.length - shown.length;
  const footer = rest > 0 ? [`… and ${plural(rest, "more file")} with shortcut changes.`] : [];
  return [...sections, ...footer].join("\n\n");
};

const writeWorkflowOutputs = async (values) => {
  const content = `${Object.entries(values)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join("\n")}\n`;
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: GitHub Actions defines this output file.
  const outputPath = process.env.GITHUB_OUTPUT;
  if (outputPath === undefined || outputPath.length === 0) {
    process.stdout.write(content);
    return;
  }
  await appendFile(outputPath, content);
};

export const runCli = async (argv) => {
  const [command, ...args] = argv;
  if (command === "check-pr") {
    if (args.length < 2 || args.length > 3) {
      return fail("Usage: check-pr <base-sha> <head-sha> [summary-path]");
    }
    const [baseSha, headSha, summaryPath] = args;
    assertGitSha(baseSha, "base SHA");
    assertGitSha(headSha, "head SHA");
    const analysis = analyzeShortcutChanges({ baseSha, headSha, mode: "pr" });
    const summary = `${renderShortcutSummary(analysis)}\n`;
    if (summaryPath === undefined) process.stdout.write(summary);
    else await writeFile(summaryPath, summary);
    await writeWorkflowOutputs({ changed: analysis.changed, files: analysis.files.length });
    return;
  }
  return fail("Usage: shortcut-changes.mjs check-pr <base-sha> <head-sha> [summary-path]");
};

const isMainModule =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMainModule) {
  try {
    await runCli(process.argv.slice(2));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}
