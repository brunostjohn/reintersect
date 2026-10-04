import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from "node:fs";
import { constants, setPriority, tmpdir } from "node:os";
import path from "node:path";

const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const DIFF_FLAGS = [
  "--no-color",
  "--no-ext-diff",
  "--no-textconv",
  "--src-prefix=a/",
  "--dst-prefix=b/",
];
const FILE_BOUNDARY = "\ndiff --git ";
const OBJECT_NAME = /^[0-9a-f]{7,64}$/;
const GIT_TIMEOUT_MS = 20_000;
const SCRATCH_PREFIX = "reintersect-review-scratch-";
const GITLINK_MODE = "160000";
const STAGE_ATTEMPTS = 3;
const SCRATCH_STALE_MS = 10 * 60_000;
const WATCHER_REGISTRY = path.join(tmpdir(), "reintersect-review-watchers");
const WATCHER_LIMIT = 4;
const WATCH_DIRECTORY_LIMIT = 8192;
const WATCH_DEBOUNCE_MS = 200;
const WATCH_MAX_WAIT_MS = 1000;
const WATCH_ALIVE_MS = 20_000;
const WATCH_EARLY_ALIVE_MS = [1000, 3000];
const WATCH_PATHS_REPORTED = 50;
const IGNORE_CHECK_LIMIT = 500;
const GIT_SIGNALS = new Set([
  "HEAD",
  "index",
  "ORIG_HEAD",
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "REBASE_HEAD",
  "FETCH_HEAD",
  "packed-refs",
]);
const runningGit = new Set();
const scratchDirectories = new Set();
const GIT_ENVIRONMENT = {
  ...process.env,
  GIT_OPTIONAL_LOCKS: "0",
  GIT_TERMINAL_PROMPT: "0",
  LC_ALL: "C",
};

const git = (
  args,
  { env = GIT_ENVIRONMENT, input, literal = false, maxBytes = Number.POSITIVE_INFINITY } = {},
) =>
  new Promise((resolve) => {
    const child = spawn(
      "git",
      ["-c", "core.quotepath=false", ...(literal ? ["--literal-pathspecs"] : []), ...args],
      { env, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "ignore"] },
    );
    const chunks = [];
    const read = { bytes: 0, truncated: false };
    const timer = setTimeout(() => child.kill("SIGKILL"), GIT_TIMEOUT_MS);

    runningGit.add(child);
    child.stdout.on("data", (chunk) => {
      if (read.truncated) return;

      read.bytes += chunk.length;
      chunks.push(chunk);

      if (read.bytes > maxBytes) {
        read.truncated = true;
        child.kill("SIGKILL");
      }
    });
    child.on("error", () => {
      clearTimeout(timer);
      runningGit.delete(child);
      resolve({ ok: false, stdout: Buffer.alloc(0), truncated: false });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      runningGit.delete(child);
      resolve({ ok: code === 0, stdout: Buffer.concat(chunks), truncated: read.truncated });
    });

    if (input !== undefined) {
      child.stdin.on("error", () => undefined);
      child.stdin.end(input);
    }
  });

const text = ({ stdout }) => stdout.toString("utf8").trim();

const nulSeparated = ({ stdout }) =>
  stdout
    .toString("utf8")
    .split("\0")
    .filter((entry) => entry.length > 0);

const objectName = (value) => (OBJECT_NAME.test(value ?? "") ? value : EMPTY_TREE);

const attempt = (run) => {
  try {
    return run();
  } catch {
    return undefined;
  }
};

const sweepStaleScratch = () => {
  const staleBefore = Date.now() - SCRATCH_STALE_MS;

  for (const name of readdirSync(tmpdir()).filter((entry) => entry.startsWith(SCRATCH_PREFIX))) {
    const directory = path.join(tmpdir(), name);
    const modifiedAt = attempt(() => statSync(directory).mtimeMs);

    if (modifiedAt !== undefined && modifiedAt < staleBefore) {
      rmSync(directory, { recursive: true, force: true });
    }
  }
};

const gitlinks = async (env) =>
  nulSeparated(await git(["ls-files", "--stage", "-z"], { env }))
    .filter((entry) => entry.startsWith(GITLINK_MODE))
    .map((entry) => entry.slice(entry.indexOf("\t") + 1));

const nestedRepositories = async (env) =>
  nulSeparated(
    await git(["ls-files", "--others", "--exclude-standard", "--full-name", "-z"], { env }),
  )
    .filter((entry) => entry.endsWith("/"))
    .map((entry) => `:(top,exclude,literal)${entry.slice(0, -1)}`);

const stageUntracked = async (env, staged, attempts = STAGE_ATTEMPTS, excluded = []) => {
  if (staged.length === 0) return;

  const added = await git(
    ["add", "--intent-to-add", "--ignore-removal", "--pathspec-from-file=-", "--pathspec-file-nul"],
    { env, input: `${[...staged, ...excluded].join("\0")}\0` },
  );

  if (added.ok) return;
  if (attempts <= 1) throw new Error("git could not list the untracked files");

  await stageUntracked(env, staged, attempts - 1, await nestedRepositories(env));
};

const existingPathspecs = (paths) =>
  paths
    .filter((entry) => attempt(() => lstatSync(entry)) !== undefined)
    .map((entry) => `:(top,literal)${entry}`);

const withScratchIndex = async (paths, run) => {
  const scratch = mkdtempSync(path.join(tmpdir(), SCRATCH_PREFIX));
  const env = { ...GIT_ENVIRONMENT, GIT_INDEX_FILE: path.join(scratch, "index") };

  scratchDirectories.add(scratch);

  try {
    const index = text(await git(["rev-parse", "--path-format=absolute", "--git-path", "index"]));

    if (existsSync(index)) copyFileSync(index, env.GIT_INDEX_FILE);

    const submodules = new Set(await gitlinks(env));

    await stageUntracked(env, paths.length === 0 ? [":/"] : existingPathspecs(paths));

    const nested = (await gitlinks(env)).filter((entry) => !submodules.has(entry));

    if (nested.length > 0) {
      await git(["update-index", "--force-remove", "-z", "--stdin"], {
        env,
        input: `${nested.join("\0")}\0`,
      });
    }

    return await run(env);
  } finally {
    scratchDirectories.delete(scratch);
    rmSync(scratch, { recursive: true, force: true });
  }
};

const resolveReferences = async ({ defaultBranch, baseSha }) => {
  const inside = await git(["rev-parse", "--is-inside-work-tree"]);

  if (!inside.ok || text(inside) !== "true") return undefined;

  const symbolic = await git(["symbolic-ref", "--quiet", "--short", "HEAD"]);
  const detached = await git(["rev-parse", "--short", "HEAD"]);
  const headCommit = await git(["rev-parse", "--verify", "--quiet", "HEAD"]);
  const remote = `origin/${defaultBranch}`;
  const mergeBase = await git(["merge-base", "HEAD", remote]);
  const head = symbolic.ok ? text(symbolic) : text(detached);
  const headTree = headCommit.ok ? text(headCommit) : EMPTY_TREE;

  if (mergeBase.ok && text(mergeBase).length > 0) {
    return { head, headTree, base: remote, mergeBase: text(mergeBase) };
  }

  const fallback = objectName(baseSha);
  const short = await git(["rev-parse", "--short", fallback]);

  return { head, headTree, base: short.ok ? text(short) : fallback, mergeBase: fallback };
};

const commitExists = async (commit) =>
  OBJECT_NAME.test(commit ?? "") &&
  (await git(["rev-parse", "--verify", "--quiet", `${commit}^{commit}`])).ok;

const literalPathspecs = (paths) => paths.map((entry) => `:(literal)${entry}`);

const readPatch = ({ scope, commit }, references, { maxBytes, paths = [], renames = true }) => {
  const pathspecs = ["--", ...literalPathspecs(paths)];
  const flags = [...DIFF_FLAGS, renames ? "--find-renames" : "--no-renames"];

  if (scope === "staged") return git(["diff", "--cached", ...flags, ...pathspecs], { maxBytes });

  if (scope === "commit") {
    return git(
      ["show", "--format=", "--diff-merges=first-parent", ...flags, commit, ...pathspecs],
      { maxBytes },
    );
  }

  const against = {
    unstaged: [],
    uncommitted: [references.headTree],
    branch: [references.mergeBase],
  }[scope];

  return withScratchIndex(paths, (env) =>
    git(["diff", ...flags, ...against, ...pathspecs], { env, maxBytes }),
  );
};

const boundedPatch = ({ stdout, truncated }, maxBytes) => {
  if (!truncated) return { patch: stdout.toString("utf8"), truncated: false };

  const patch = stdout.subarray(0, maxBytes).toString("utf8");
  const cut = patch.lastIndexOf(FILE_BOUNDARY);

  return { patch: cut === -1 ? "" : patch.slice(0, cut + 1), truncated: true };
};

const splitSections = (patch) =>
  patch.length === 0
    ? []
    : patch
        .split(FILE_BOUNDARY)
        .map((section, index) => (index === 0 ? section : `diff --git ${section}`))
        .map((section) => (section.endsWith("\n") ? section : `${section}\n`))
        .filter((section) => section.startsWith("diff --git "));

const C_ESCAPES = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, "\\": 92 };

const unquote = (value) => {
  if (!(value.length >= 2 && value.startsWith('"') && value.endsWith('"'))) return value;

  const chunks = [...value.slice(1, -1).matchAll(/\\([0-7]{3}|.)|([^\\]+)/gsu)].map(
    ([, escaped, plain]) => {
      if (plain !== undefined) return Buffer.from(plain, "utf8");
      if (/^[0-7]{3}$/.test(escaped)) return Buffer.from([Number.parseInt(escaped, 8)]);

      return Buffer.from([C_ESCAPES[escaped] ?? escaped.charCodeAt(0)]);
    },
  );

  return Buffer.concat(chunks).toString("utf8");
};

const sidePath = (value, prefix) => {
  const name = unquote(value.replace(/\t$/, ""));

  if (name === "/dev/null") return null;

  return name.startsWith(prefix) ? name.slice(prefix.length) : name;
};

const headerPaths = (line) => {
  const rest = line.slice("diff --git ".length);
  const quoted = rest.match(/^("(?:[^"\\]|\\.)*"|\S+) ("(?:[^"\\]|\\.)*"|\S+)$/);

  if (rest.startsWith('"') && quoted !== null) {
    return [sidePath(quoted[1], "a/"), sidePath(quoted[2], "b/")];
  }

  const half = (rest.length - 1) / 2;

  return [sidePath(rest.slice(0, half), "a/"), sidePath(rest.slice(half + 1), "b/")];
};

const headerValue = (lines, prefix) => {
  const line = lines.find((candidate) => candidate.startsWith(prefix));

  return line === undefined ? undefined : line.slice(prefix.length);
};

const describeSection = (section) => {
  const lines = section.split("\n");
  const hunkStart = lines.findIndex((line) => line.startsWith("@@"));
  const header = lines.slice(1, hunkStart === -1 ? undefined : hunkStart);
  const hunks = hunkStart === -1 ? [] : lines.slice(hunkStart).filter((line) => line.length > 0);
  const minusLine = headerValue(header, "--- ");
  const plusLine = headerValue(header, "+++ ");
  const renameFromLine = headerValue(header, "rename from ");
  const renameToLine = headerValue(header, "rename to ");
  const minus = minusLine === undefined ? undefined : sidePath(minusLine, "a/");
  const plus = plusLine === undefined ? undefined : sidePath(plusLine, "b/");
  const renameFrom = renameFromLine === undefined ? null : unquote(renameFromLine);
  const renameTo = renameToLine === undefined ? null : unquote(renameToLine);
  const [headerFrom, headerTo] = headerPaths(lines[0]);
  const from = renameFrom ?? (minus === undefined ? headerFrom : minus);
  const to = renameTo ?? (plus === undefined ? headerTo : plus);
  const created =
    header.some((line) => line.startsWith("new file mode")) ||
    (minus === null && plus !== undefined);
  const removed =
    header.some((line) => line.startsWith("deleted file mode")) ||
    (plus === null && minus !== undefined);
  const renamed = renameFrom !== null && renameTo !== null;
  const statuses = [
    [created, "added"],
    [removed, "deleted"],
    [renamed, "renamed"],
  ];

  return {
    path: removed ? (from ?? headerFrom) : (to ?? headerTo),
    previousPath: renamed ? renameFrom : null,
    status: statuses.find(([matches]) => matches)?.[1] ?? "modified",
    binary: header.some(
      (line) => line.startsWith("Binary files ") || line.startsWith("GIT binary patch"),
    ),
    additions: hunks.filter((line) => line.startsWith("+")).length,
    deletions: hunks.filter((line) => line.startsWith("-")).length,
    lines: hunks.length,
    bytes: Buffer.byteLength(section),
    hash: createHash("sha1").update(section).digest("hex"),
  };
};

const mergedEntry = (first, next) => {
  const section = `${first.section}${next.section}`;
  const { summary } = next;

  return {
    section,
    summary: {
      ...first.summary,
      status: "modified",
      binary: first.summary.binary || summary.binary,
      additions: first.summary.additions + summary.additions,
      deletions: first.summary.deletions + summary.deletions,
      lines: first.summary.lines + summary.lines,
      bytes: Buffer.byteLength(section),
      hash: createHash("sha1").update(section).digest("hex"),
    },
  };
};

const fileEntries = (sections) => [
  ...sections
    .reduce((entries, section) => {
      const summary = describeSection(section);
      const first = entries.get(summary.path);

      return entries.set(
        summary.path,
        first === undefined ? { section, summary } : mergedEntry(first, { section, summary }),
      );
    }, new Map())
    .values(),
];

const readCommits = async (limit) =>
  nulSeparated(await git(["log", "-z", "-n", String(limit), "--format=%H%x1f%h%x1f%s", "HEAD"]))
    .map((entry) => entry.replace(/^\n/, "").split("\u001f"))
    .filter(([sha, shortSha]) => sha?.length > 0 && shortSha !== undefined)
    .map(([sha, shortSha, ...subject]) => ({ sha, shortSha, subject: subject.join("\u001f") }));

const diff = async (options) => {
  const references = await resolveReferences(options);

  if (references === undefined) return { _tag: "NoRepository" };
  if (options.scope === "commit" && !(await commitExists(options.commit))) {
    return { _tag: "CommitNotFound" };
  }

  const commits = await readCommits(options.commitLimit);
  const read = await readPatch(options, references, { maxBytes: options.patchMaxBytes });

  if (!(read.ok || read.truncated)) throw new Error("git could not produce the patch");

  const bounded = boundedPatch(read, options.patchMaxBytes);
  const entries = fileEntries(splitSections(bounded.patch));
  const listed = entries.slice(0, options.fileLimit);
  const truncated = bounded.truncated || listed.length < entries.length;
  const revision = createHash("sha1")
    .update(JSON.stringify([references.head, references.base, commits, truncated]))
    .update(listed.map(({ section }) => section).join(""))
    .digest("hex");

  if (revision === options.known) return { _tag: "Unchanged", revision };

  return {
    _tag: "Diff",
    revision,
    head: references.head,
    base: references.base,
    commits,
    files: listed.map(({ summary }) => summary),
    truncated,
  };
};

const readEntries = async (options, references, { targets, renames, maxBytes }) => {
  if (targets.length === 0 || maxBytes <= 0) return [];

  const paths = [
    ...new Set(
      targets.flatMap(({ path: current, previousPath }) => [current, previousPath ?? current]),
    ),
  ];
  const read = await readPatch(options, references, { maxBytes, paths, renames });

  if (!(read.ok || read.truncated)) throw new Error("git could not produce the patch");

  return fileEntries(splitSections(boundedPatch(read, maxBytes).patch));
};

const patches = async (options) => {
  const references = await resolveReferences(options);

  if (references === undefined) return { _tag: "NoRepository" };
  if (options.scope === "commit" && !(await commitExists(options.commit))) {
    return { _tag: "CommitNotFound" };
  }

  const wanted = options.files.slice(0, options.batchFiles);
  const renamed = await readEntries(options, references, {
    targets: wanted.filter(({ previousPath }) => previousPath),
    renames: true,
    maxBytes: options.budgetBytes,
  });
  const used = renamed.reduce((total, { summary }) => total + summary.bytes, 0);
  const plain = await readEntries(options, references, {
    targets: wanted.filter(({ previousPath }) => !previousPath),
    renames: false,
    maxBytes: options.budgetBytes - used,
  });
  const byPath = new Map([...renamed, ...plain].map((entry) => [entry.summary.path, entry]));

  return {
    _tag: "Patches",
    files: wanted.map(({ path: current }) => {
      const entry = byPath.get(current);

      if (entry === undefined) return { path: current, hash: null, patch: null, state: "missing" };

      return entry.summary.bytes > options.filePatchMaxBytes
        ? { path: current, hash: entry.summary.hash, patch: null, state: "tooLarge" }
        : { path: current, hash: entry.summary.hash, patch: entry.section, state: "ready" };
    }),
  };
};

const readObject = async (spec, maxBytes) => {
  const blob = await git(["cat-file", "blob", spec], { maxBytes });

  return blob.ok && !blob.truncated ? blob.stdout.toString("utf8") : null;
};

const readWorktree = async (relativePath, maxBytes) => {
  const root = realpathSync(text(await git(["rev-parse", "--show-toplevel"])));
  const requested = path.resolve(root, relativePath);

  return (
    attempt(() => {
      const directory = realpathSync(path.dirname(requested));
      const target = path.join(directory, path.basename(requested));

      if (directory !== root && !directory.startsWith(`${root}${path.sep}`)) return null;

      const stats = lstatSync(target);

      if (stats.isSymbolicLink()) return readlinkSync(target);
      if (!stats.isFile() || stats.size > maxBytes) return null;

      return readFileSync(target, "utf8");
    }) ?? null
  );
};

const file = async (options) => {
  const references = await resolveReferences(options);

  if (references === undefined) return { _tag: "NoRepository" };
  if (options.scope === "commit" && !(await commitExists(options.commit))) {
    return { _tag: "CommitNotFound" };
  }

  const { scope, commit, path: current, previousPath = current, fileMaxBytes } = options;
  const object = (ref, target) => readObject(`${ref}:${target}`, fileMaxBytes);
  const worktree = () => readWorktree(current, fileMaxBytes);
  const sides = {
    staged: [() => object(references.headTree, previousPath), () => object("", current)],
    unstaged: [() => object("", previousPath), worktree],
    uncommitted: [() => object(references.headTree, previousPath), worktree],
    branch: [() => object(references.mergeBase, previousPath), worktree],
    commit: [() => object(`${commit}^`, previousPath), () => object(commit, current)],
  }[scope];

  return { _tag: "Contents", oldContents: await sides[0](), newContents: await sides[1]() };
};

const emit = (event) => process.stdout.write(`${JSON.stringify(event)}\n`);

const directoriesOf = (files) => {
  const directories = new Set(["."]);
  const addWithAncestors = (directory) => {
    if (directories.has(directory)) return;

    directories.add(directory);
    addWithAncestors(path.posix.dirname(directory));
  };

  for (const entry of files) addWithAncestors(path.posix.dirname(entry));

  return directories;
};

const claimWatcherSlot = () => {
  mkdirSync(WATCHER_REGISTRY, { recursive: true });

  const program = path.basename(process.argv[1]);
  const live = readdirSync(WATCHER_REGISTRY).filter((pid) => {
    const alive =
      attempt(() => readFileSync(`/proc/${pid}/cmdline`, "utf8"))?.includes(program) === true;

    if (!alive) rmSync(path.join(WATCHER_REGISTRY, pid), { force: true });

    return alive;
  });

  if (live.length >= WATCHER_LIMIT) return false;

  const slot = path.join(WATCHER_REGISTRY, String(process.pid));

  writeFileSync(slot, "");
  process.on("exit", () => rmSync(slot, { force: true }));

  return true;
};

const watchRepository = async ({ maxSeconds = 1800 }) => {
  const inside = await git(["rev-parse", "--is-inside-work-tree"]);

  if (!inside.ok || text(inside) !== "true") {
    emit({ _tag: "NoRepository" });

    return;
  }

  if (!claimWatcherSlot()) {
    emit({ _tag: "Busy" });

    return;
  }

  const root = text(await git(["rev-parse", "--show-toplevel"]));
  const gitDirectory = text(await git(["rev-parse", "--absolute-git-dir"]));
  const watchers = new Map();
  const pending = { paths: new Set(), git: false };
  const schedule = { timer: undefined, firstAt: undefined, flushing: false, partial: false };

  const directoryStats = (directory) => {
    const stats = attempt(() => lstatSync(path.join(root, directory)));

    return stats?.isDirectory() === true ? stats : undefined;
  };

  const unwatchTree = (directory) => {
    for (const [watched, { watcher }] of watchers) {
      if (watched !== directory && !watched.startsWith(`${directory}/`)) continue;

      watcher.close();
      watchers.delete(watched);
    }
  };

  const watchDirectory = (directory) => {
    const stats = directoryStats(directory);

    if (stats === undefined || watchers.has(directory)) return;
    if (watchers.size >= WATCH_DIRECTORY_LIMIT) {
      schedule.partial = true;

      return;
    }

    const watcher = attempt(() =>
      watch(path.join(root, directory), (_event, name) => {
        const removedItself =
          name === path.posix.basename(directory) && directoryStats(directory) === undefined;
        const changed =
          name === null || removedItself ? directory : path.posix.join(directory, name);

        if (changed === ".git" || changed.startsWith(".git/")) return;

        pending.paths.add(changed);
        queue();
      }),
    );

    if (watcher === undefined) {
      schedule.partial = true;

      return;
    }

    watcher.on("error", () => unwatchTree(directory));
    watchers.set(directory, { watcher, inode: stats.ino });
  };

  const watchGitSignals = (directory, names) => {
    const watcher = attempt(() =>
      watch(directory, (_event, name) => {
        if (!names.has(name)) return;

        pending.git = true;
        queue();
      }),
    );

    if (watcher === undefined) schedule.partial = true;
    else watcher.on("error", () => watcher.close());
  };

  const ignoredAmong = async (paths) =>
    new Set(
      nulSeparated(
        await git(["check-ignore", "-z", "--stdin"], { input: `${paths.join("\0")}\0` }),
      ),
    );

  const withoutIgnored = async (paths) => {
    if (paths.length === 0 || paths.length > IGNORE_CHECK_LIMIT) return paths;

    const ignored = await ignoredAmong(paths);

    return paths.filter((changed) => !ignored.has(changed));
  };

  const subdirectories = (directory) =>
    (attempt(() => readdirSync(path.join(root, directory), { withFileTypes: true })) ?? [])
      .filter((entry) => entry.isDirectory() && entry.name !== ".git")
      .map((entry) => path.posix.join(directory, entry.name))
      .filter((child) => !existsSync(path.join(root, child, ".git")));

  const watchBelow = async (directories) => {
    const children = directories.flatMap(subdirectories);

    if (children.length === 0) return;
    if (watchers.size >= WATCH_DIRECTORY_LIMIT) {
      schedule.partial = true;

      return;
    }

    const ignored = await ignoredAmong(children);
    const kept = children.filter((child) => !ignored.has(child));

    for (const child of kept) watchDirectory(child);

    await watchBelow(kept.filter((child) => watchers.has(child)));
  };

  const watchTracked = async () => {
    for (const directory of directoriesOf(nulSeparated(await git(["ls-files", "-z"])))) {
      watchDirectory(directory);
    }
  };

  const replacedOrCreated = (changed) => {
    const known = watchers.get(changed);
    const stats = directoryStats(changed);

    if (known !== undefined && stats?.ino !== known.inode) unwatchTree(changed);

    return stats !== undefined && !watchers.has(changed);
  };

  const flush = async () => {
    if (schedule.flushing) return;

    const paths = [...pending.paths];
    const gitChanged = pending.git;

    schedule.flushing = true;
    schedule.firstAt = undefined;
    pending.paths.clear();
    pending.git = false;

    try {
      const kept = await withoutIgnored(paths);
      const created = kept.filter(replacedOrCreated);

      for (const directory of created) watchDirectory(directory);

      await watchBelow(created);
      if (gitChanged) await watchTracked();

      if (kept.length > 0 || gitChanged) {
        emit({
          _tag: "Changed",
          paths: kept.slice(0, WATCH_PATHS_REPORTED),
          total: kept.length,
          git: gitChanged,
        });
      }
    } finally {
      schedule.flushing = false;
      if (pending.paths.size > 0 || pending.git) queue();
    }
  };

  const queue = () => {
    const now = Date.now();

    schedule.firstAt ??= now;
    clearTimeout(schedule.timer);
    schedule.timer = setTimeout(
      flush,
      Math.max(0, Math.min(WATCH_DEBOUNCE_MS, schedule.firstAt + WATCH_MAX_WAIT_MS - now)),
    );
  };

  watchDirectory(".");
  await watchBelow(["."]);
  await watchTracked();
  watchGitSignals(gitDirectory, GIT_SIGNALS);
  if (existsSync(path.join(gitDirectory, "logs"))) {
    watchGitSignals(path.join(gitDirectory, "logs"), new Set(["HEAD"]));
  }

  emit({ _tag: "Ready", directories: watchers.size, partial: schedule.partial });
  setInterval(() => emit({ _tag: "Alive" }), WATCH_ALIVE_MS);
  for (const delay of WATCH_EARLY_ALIVE_MS) setTimeout(() => emit({ _tag: "Alive" }), delay);
  setTimeout(() => {
    emit({ _tag: "Expired" });
    process.exit(0);
  }, maxSeconds * 1000);
};

const COMMANDS = { diff, patches, file, watch: watchRepository };

const main = async () => {
  const [name, encoded = "{}"] = process.argv.slice(2);
  const command = COMMANDS[name];

  if (command === undefined) throw new Error(`unknown command: ${name}`);

  attempt(() => setPriority(constants.priority.PRIORITY_BELOW_NORMAL));

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => {
      for (const child of runningGit) child.kill("SIGKILL");
      for (const scratch of scratchDirectories) rmSync(scratch, { recursive: true, force: true });

      process.exit(0);
    });
  }

  sweepStaleScratch();

  const result = await command(JSON.parse(encoded));

  if (result !== undefined) process.stdout.write(JSON.stringify(result));
};

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
