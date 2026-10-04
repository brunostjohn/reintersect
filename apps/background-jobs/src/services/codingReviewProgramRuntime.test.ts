import type { CodingReviewFileSummary } from "@reintersect/effect/codingReview";
import { execFileSync, spawn } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "@effect/vitest";
import {
  ReviewProgramDiff,
  ReviewProgramFile,
  ReviewProgramPatches,
  ReviewProgramWatchEvent,
} from "@reintersect/effect/codingReviewProgram";
import { Schema } from "effect";

const PROGRAM = createRequire(import.meta.url).resolve(
  "@reintersect/sandbox-image/runtime/review-program.mjs",
);
const LIMITS = {
  commitLimit: 30,
  patchMaxBytes: 8 * 1024 * 1024,
  fileLimit: 5000,
  filePatchMaxBytes: 1024 * 1024,
  fileMaxBytes: 2 * 1024 * 1024,
  batchFiles: 50,
  budgetBytes: 8 * 1024 * 1024,
};
const IDENTITY = {
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
};

const decodeDiff = Schema.decodeUnknownSync(Schema.parseJson(ReviewProgramDiff));
const decodeFile = Schema.decodeUnknownSync(Schema.parseJson(ReviewProgramFile));
const decodePatches = Schema.decodeUnknownSync(Schema.parseJson(ReviewProgramPatches));
const decodeEvent = Schema.decodeUnknownSync(Schema.parseJson(ReviewProgramWatchEvent));

const fixture = { root: "", work: "", baseSha: "" };

const git = (...args: ReadonlyArray<string>) =>
  execFileSync("git", args, {
    cwd: fixture.work,
    encoding: "utf8",
    env: { ...process.env, ...IDENTITY },
  }).trim();

const program = (command: "diff" | "patches" | "file", input: object, cwd = fixture.work) =>
  execFileSync(
    "node",
    [
      PROGRAM,
      command,
      JSON.stringify({ ...LIMITS, defaultBranch: "dev", baseSha: fixture.baseSha, ...input }),
    ],
    { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );

const diff = (input: object) => decodeDiff(program("diff", input));

const patches = (input: object) => decodePatches(program("patches", input));

const changedFiles = (files: ReadonlyArray<CodingReviewFileSummary>) =>
  files.map(({ path, previousPath }) =>
    previousPath === null ? path : `${previousPath} -> ${path}`,
  );

const looseObjects = () =>
  readdirSync(join(fixture.work, ".git/objects"), { recursive: true }).length;

const scratchDirectories = () =>
  readdirSync(tmpdir()).filter((name) => name.startsWith("reintersect-review-scratch-")).length;

beforeAll(() => {
  fixture.root = mkdtempSync(join(tmpdir(), "review-program-test-"));
  fixture.work = join(fixture.root, "work");

  execFileSync("git", ["init", "--quiet", "--bare", "-b", "dev", join(fixture.root, "origin.git")]);
  execFileSync("git", ["clone", "--quiet", join(fixture.root, "origin.git"), fixture.work], {
    stdio: "ignore",
  });
  git("checkout", "--quiet", "-b", "dev");
  mkdirSync(join(fixture.work, "src/lib"), { recursive: true });
  writeFileSync(join(fixture.work, ".gitignore"), "node_modules/\n*.log\n");
  writeFileSync(join(fixture.work, "src/a.ts"), "one\ntwo\nthree\n");
  writeFileSync(
    join(fixture.work, "src/old name.ts"),
    Array.from({ length: 30 }, (_, line) => `line ${line}\n`).join(""),
  );
  writeFileSync(join(fixture.work, "src/lib/keep.ts"), "keep\n");
  git("add", "--all");
  git("commit", "--quiet", "-m", "chore: base");
  git("push", "--quiet", "origin", "dev");
  fixture.baseSha = git("rev-parse", "HEAD");

  git("checkout", "--quiet", "-b", "feature/review");
  writeFileSync(join(fixture.work, "src/a.ts"), "one\nTWO\nthree\n");
  git("commit", "--quiet", "--all", "-m", "feat: shout two\u001epatch");
  git("mv", "src/old name.ts", "src/new name.ts");
  writeFileSync(join(fixture.work, "src/a.ts"), "one\nTWO\nthree\nfour\n");
  writeFileSync(join(fixture.work, "src/untracked it's.ts"), "brand new\n");
  mkdirSync(join(fixture.work, "node_modules/x"), { recursive: true });
  writeFileSync(join(fixture.work, "node_modules/x/index.js"), "ignored\n");
});

afterAll(() => {
  rmSync(fixture.root, { recursive: true, force: true });
});

describe("review program diff", () => {
  it("lists the right files for every scope, renames and untracked files included", () => {
    const branch = diff({ scope: "branch" });
    const uncommitted = diff({ scope: "uncommitted" });
    const unstaged = diff({ scope: "unstaged" });
    const staged = diff({ scope: "staged" });
    const commit = diff({ scope: "commit", commit: git("rev-parse", "HEAD") });

    if (branch._tag !== "Diff" || uncommitted._tag !== "Diff") throw new Error("expected diffs");
    if (unstaged._tag !== "Diff" || staged._tag !== "Diff" || commit._tag !== "Diff") {
      throw new Error("expected diffs");
    }

    expect(branch).toMatchObject({ head: "feature/review", base: "origin/dev", truncated: false });
    expect(branch.commits.map(({ subject }) => subject)).toStrictEqual([
      "feat: shout two\u001epatch",
      "chore: base",
    ]);
    expect(changedFiles(branch.files)).toStrictEqual([
      "src/a.ts",
      "src/old name.ts -> src/new name.ts",
      "src/untracked it's.ts",
    ]);
    expect(changedFiles(uncommitted.files)).toStrictEqual(changedFiles(branch.files));
    expect(changedFiles(unstaged.files)).toStrictEqual(["src/a.ts", "src/untracked it's.ts"]);
    expect(unstaged.files.map(({ status }) => status)).toStrictEqual(["modified", "added"]);
    expect(branch.files.find(({ path }) => path === "src/a.ts")).toMatchObject({
      status: "modified",
      binary: false,
      additions: 2,
      deletions: 1,
    });
    expect(changedFiles(staged.files)).toStrictEqual(["src/old name.ts -> src/new name.ts"]);
    expect(changedFiles(commit.files)).toStrictEqual(["src/a.ts"]);
  });

  it("leaves the index, the object store and the temp directory as it found them", () => {
    const index = readFileSync(join(fixture.work, ".git/index"));
    const objects = looseObjects();
    const scratch = scratchDirectories();

    diff({ scope: "branch" });
    diff({ scope: "uncommitted" });
    diff({ scope: "unstaged" });

    expect(readFileSync(join(fixture.work, ".git/index")).equals(index)).toBe(true);
    expect(looseObjects()).toBe(objects);
    expect(scratchDirectories()).toBe(scratch);
  });

  it("keeps untracked files in the diff while other files come and go", async () => {
    const churn = spawn(
      "bash",
      ["-c", "while true; do echo x > churn-$RANDOM.tmp; rm -f churn-*.tmp; done"],
      { cwd: fixture.work, stdio: "ignore" },
    );

    try {
      await new Promise((resolve) => setTimeout(resolve, 100));

      const seen = Array.from({ length: 12 }, () => diff({ scope: "branch" })).map(
        (answer) =>
          answer._tag === "Diff" && changedFiles(answer.files).includes("src/untracked it's.ts"),
      );

      expect(seen).toStrictEqual(seen.map(() => true));
    } finally {
      churn.kill("SIGKILL");
      for (const name of readdirSync(fixture.work).filter((entry) => entry.endsWith(".tmp"))) {
        rmSync(join(fixture.work, name), { force: true });
      }
    }
  });

  it("reviews around a repository created inside the checkout", () => {
    const nested = join(fixture.work, "scaffold");

    execFileSync("git", ["init", "--quiet", nested]);

    const withEmptyRepository = diff({ scope: "branch" });

    rmSync(nested, { recursive: true, force: true });

    if (withEmptyRepository._tag !== "Diff") throw new Error("expected a diff");

    expect(changedFiles(withEmptyRepository.files)).toStrictEqual([
      "src/a.ts",
      "src/old name.ts -> src/new name.ts",
      "src/untracked it's.ts",
    ]);
  });

  it("sweeps scratch directories that an interrupted run left behind", () => {
    const scratch = join(tmpdir(), "reintersect-review-scratch-stale");
    const longAgo = new Date(Date.now() - 60 * 60_000);

    mkdirSync(scratch, { recursive: true });
    utimesSync(scratch, longAgo, longAgo);

    diff({ scope: "staged" });

    expect(existsSync(scratch)).toBe(false);
  });

  it("answers with only the revision when the reader already holds it", () => {
    const first = diff({ scope: "branch" });

    if (first._tag !== "Diff") throw new Error("expected a diff");

    expect(diff({ scope: "branch", known: first.revision })).toStrictEqual({
      _tag: "Unchanged",
      revision: first.revision,
    });

    appendFileSync(join(fixture.work, "src/lib/keep.ts"), "changed\n");

    const second = diff({ scope: "branch", known: first.revision });

    writeFileSync(join(fixture.work, "src/lib/keep.ts"), "keep\n");

    expect(second).toMatchObject({ _tag: "Diff" });
    expect(second).not.toMatchObject({ revision: first.revision });
  });

  it("cuts an oversized patch at a file boundary", () => {
    const cut = diff({ scope: "branch", patchMaxBytes: 300 });

    if (cut._tag !== "Diff") throw new Error("expected a diff");

    expect(cut.truncated).toBe(true);
    expect(cut.files.reduce((total, { bytes }) => total + bytes, 0)).toBeLessThanOrEqual(300);
    expect(changedFiles(cut.files)).toStrictEqual([
      "src/a.ts",
      "src/old name.ts -> src/new name.ts",
    ]);
  });

  it("reads the patches of chosen files with the hashes the listing promised", () => {
    const listing = diff({ scope: "branch" });

    if (listing._tag !== "Diff") throw new Error("expected a diff");

    const read = patches({
      scope: "branch",
      files: [
        { path: "src/new name.ts", previousPath: "src/old name.ts" },
        { path: "src/untracked it's.ts" },
        { path: "src/never.ts" },
      ],
    });

    if (read._tag !== "Patches") throw new Error("expected patches");

    const hashes = new Map(listing.files.map(({ path, hash }) => [path, hash]));

    expect(read.files.map(({ path, state }) => [path, state])).toStrictEqual([
      ["src/new name.ts", "ready"],
      ["src/untracked it's.ts", "ready"],
      ["src/never.ts", "missing"],
    ]);
    expect(read.files[0]?.patch).toContain("rename from src/old name.ts");
    expect(read.files[0]?.hash).toBe(hashes.get("src/new name.ts"));
    expect(read.files[1]?.hash).toBe(hashes.get("src/untracked it's.ts"));
    expect(read.files[2]).toMatchObject({ hash: null, patch: null });
  });

  it("lists a file swapped for a symlink once and never pairs files the listing left apart", () => {
    const root = mkdtempSync(join(tmpdir(), "review-program-types-"));
    const work = join(root, "work");
    const run = (...args: ReadonlyArray<string>) =>
      execFileSync("git", args, { cwd: work, env: { ...process.env, ...IDENTITY } });

    try {
      execFileSync("git", ["init", "--quiet", "--bare", "-b", "dev", join(root, "origin.git")]);
      execFileSync("git", ["clone", "--quiet", join(root, "origin.git"), work], {
        stdio: "ignore",
      });
      run("checkout", "--quiet", "-b", "dev");
      writeFileSync(join(work, "AGENTS.md"), "agents\n");
      writeFileSync(join(work, "CLAUDE.md"), "claude\n");
      for (const name of ["one", "two"]) {
        writeFileSync(
          join(work, `${name}.txt`),
          Array.from({ length: 40 }, (_, line) => `${name} ${line}\n`).join(""),
        );
      }
      run("add", "--all");
      run("commit", "--quiet", "-m", "chore: base");
      run("push", "--quiet", "origin", "dev");
      run("checkout", "--quiet", "-b", "feature");
      run("config", "diff.renameLimit", "1");
      rmSync(join(work, "CLAUDE.md"));
      symlinkSync("AGENTS.md", join(work, "CLAUDE.md"));
      for (const name of ["one", "two"]) {
        renameSync(join(work, `${name}.txt`), join(work, `${name}-moved.txt`));
        appendFileSync(join(work, `${name}-moved.txt`), "extra\n");
      }

      const listing = decodeDiff(program("diff", { scope: "branch" }, work));

      if (listing._tag !== "Diff") throw new Error("expected a diff");

      const read = decodePatches(
        program(
          "patches",
          { scope: "branch", files: listing.files.map(({ path }) => ({ path })) },
          work,
        ),
      );

      if (read._tag !== "Patches") throw new Error("expected patches");

      expect(listing.files.map(({ path, status }) => [path, status])).toStrictEqual([
        ["CLAUDE.md", "modified"],
        ["one-moved.txt", "added"],
        ["one.txt", "deleted"],
        ["two-moved.txt", "added"],
        ["two.txt", "deleted"],
      ]);
      expect(read.files.map(({ path, hash, state }) => [path, hash, state])).toStrictEqual(
        listing.files.map(({ path, hash }) => [path, hash, "ready"]),
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("names patches too large to send instead of sending them", () => {
    const read = patches({ scope: "branch", filePatchMaxBytes: 10, files: [{ path: "src/a.ts" }] });

    if (read._tag !== "Patches") throw new Error("expected patches");

    expect(read.files).toStrictEqual([
      { path: "src/a.ts", hash: expect.any(String), patch: null, state: "tooLarge" },
    ]);
  });

  it("fails instead of showing an empty diff when git cannot produce the patch", () => {
    expect(() =>
      program("diff", {
        scope: "branch",
        defaultBranch: "no-such-branch",
        baseSha: "0000000000000000000000000000000000000001",
      }),
    ).toThrow();
  });

  it("names a missing repository or commit, and never runs a commit as an option", () => {
    const outside = mkdtempSync(join(tmpdir(), "review-program-outside-"));

    expect(decodeDiff(program("diff", { scope: "branch" }, outside))).toStrictEqual({
      _tag: "NoRepository",
    });
    expect(diff({ scope: "commit", commit: "deadbeef" })).toStrictEqual({
      _tag: "CommitNotFound",
    });
    expect(diff({ scope: "commit", commit: `--output=${join(outside, "pwned")}` })).toStrictEqual({
      _tag: "CommitNotFound",
    });
    expect(readdirSync(outside)).toStrictEqual([]);

    rmSync(outside, { recursive: true, force: true });
  });
});

describe("review program file", () => {
  it("reads both sides of a rename and an untracked file", () => {
    const renamed = decodeFile(
      program("file", {
        scope: "branch",
        path: "src/new name.ts",
        previousPath: "src/old name.ts",
      }),
    );
    const untracked = decodeFile(
      program("file", { scope: "branch", path: "src/untracked it's.ts" }),
    );

    if (renamed._tag !== "Contents") throw new Error("expected contents");

    expect(renamed.oldContents).toBe(renamed.newContents);
    expect(renamed.newContents?.split("\n")).toHaveLength(31);
    expect(untracked).toStrictEqual({
      _tag: "Contents",
      oldContents: null,
      newContents: "brand new\n",
    });
  });

  it("stays inside the repository", () => {
    symlinkSync("/etc/hostname", join(fixture.work, "src/link.ts"));
    symlinkSync("/etc", join(fixture.work, "src/linked-directory"));

    const link = decodeFile(program("file", { scope: "branch", path: "src/link.ts" }));
    const outside = decodeFile(program("file", { scope: "branch", path: "../../etc/hostname" }));
    const throughDirectory = decodeFile(
      program("file", { scope: "branch", path: "src/linked-directory/hostname" }),
    );

    rmSync(join(fixture.work, "src/link.ts"));
    rmSync(join(fixture.work, "src/linked-directory"));

    expect(link).toStrictEqual({
      _tag: "Contents",
      oldContents: null,
      newContents: "/etc/hostname",
    });
    expect(outside).toStrictEqual({ _tag: "Contents", oldContents: null, newContents: null });
    expect(throughDirectory).toStrictEqual({
      _tag: "Contents",
      oldContents: null,
      newContents: null,
    });
  });
});

describe("review program watch", () => {
  it("reports edits and git changes once each, and stays quiet about ignored files", async () => {
    const watcher = spawn("node", [PROGRAM, "watch", JSON.stringify({ maxSeconds: 30 })], {
      cwd: fixture.work,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const seen: ReviewProgramWatchEvent[] = [];
    const buffered = { text: "" };
    const waiters: Array<() => void> = [];

    watcher.stdout.setEncoding("utf8");
    watcher.stdout.on("data", (chunk: string) => {
      const lines = `${buffered.text}${chunk}`.split("\n");

      buffered.text = lines.pop() ?? "";
      seen.push(...lines.map((line) => decodeEvent(line)).filter(({ _tag }) => _tag !== "Alive"));
      for (const wake of waiters.splice(0)) wake();
    });

    const until = async (count: number) => {
      while (seen.length < count) {
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
        });
      }
    };
    const settle = () => new Promise((resolve) => setTimeout(resolve, 700));

    try {
      await until(1);

      writeFileSync(join(fixture.work, "debug.log"), "ignored\n");
      writeFileSync(join(fixture.work, "node_modules/x/other.js"), "ignored\n");
      await settle();

      for (const line of ["a", "b", "c"]) appendFileSync(join(fixture.work, "src/a.ts"), line);
      await until(2);

      mkdirSync(join(fixture.work, "src/fresh/deep"), { recursive: true });
      await until(3);
      writeFileSync(join(fixture.work, "src/fresh/deep/new.ts"), "new\n");
      await until(4);

      renameSync(join(fixture.work, "src/fresh"), join(fixture.work, "src/moved"));
      await until(5);

      git("add", "src/a.ts");
      await until(6);
    } finally {
      watcher.kill("SIGTERM");
    }

    expect(seen[0]).toMatchObject({ _tag: "Ready", partial: false });
    expect(seen.slice(1, 4)).toStrictEqual([
      { _tag: "Changed", paths: ["src/a.ts"], total: 1, git: false },
      { _tag: "Changed", paths: ["src/fresh"], total: 1, git: false },
      { _tag: "Changed", paths: ["src/fresh/deep/new.ts"], total: 1, git: false },
    ]);
    expect(seen[4]).toMatchObject({ _tag: "Changed", git: false });
    expect(seen[5]).toMatchObject({ _tag: "Changed", git: true });
    expect(seen.flatMap((event) => (event._tag === "Changed" ? event.paths : []))).not.toContain(
      "debug.log",
    );
  }, 20_000);
});
