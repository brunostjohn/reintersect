import type { AllParts, ViewPart } from "$lib/components/agents/parts/types";
import { describe, expect, it } from "vitest";
import {
  getCodingToolPart,
  getFileChangeOutput,
} from "$lib/components/agents/parts/codingActivity";
import { harnessChain, harnessTurnItems } from "./harnessCoverageFixtures";
import { normalizeHarnessItem } from "./harnessItems";

const LIVE = { live: true };

const normalize = (...parts: unknown[]) =>
  parts.flatMap((part) => normalizeHarnessItem(part as AllParts, LIVE));

const previewOf = (part: unknown) => {
  const [item] = harnessTurnItems([{ type: "step-start" }, part]).items;

  return normalizeHarnessItem(item?.part as AllParts, LIVE);
};

const folded = (...parts: unknown[]) => harnessChain([{ type: "step-start" }, ...parts], LIVE);

const changesOf = (part: ViewPart | undefined) => {
  const codingPart = part === undefined ? undefined : getCodingToolPart(part);

  return codingPart === undefined ? undefined : getFileChangeOutput(codingPart)?.changes;
};

const tool = (type: string, fields: Record<string, unknown>) => ({
  type,
  toolCallId: `${type}-1`,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const fileNotice = (event: string, path: string) => ({
  type: "dynamic-tool",
  toolName: "fileChange",
  toolCallId: `file-change-${event}-${path}`,
  state: "output-available",
  input: { event, path },
  output: { event, path },
  providerExecuted: true,
});

const patch = (...lines: string[]) =>
  tool("tool-apply_patch", {
    input: ["*** Begin Patch", ...lines, "*** End Patch", ""].join("\n"),
    output: "Exit code: 0\nWall time: 0 seconds\nOutput:\nSuccess.\n",
  });

describe("harness file tools", () => {
  it("reads an image Codex viewed as a file read", () => {
    const [part] = normalize(
      tool("tool-view_image", { input: { path: "/tmp/screenshot.png" }, output: "Image viewed." }),
    );

    expect(part).toStrictEqual({
      type: "tool-ReadFile",
      toolCallId: "tool-view_image-1",
      state: "output-available",
      input: { path: "/tmp/screenshot.png" },
      output: "Image viewed.",
    });
  });

  it("turns glob and grep into file searches", () => {
    const parts = normalize(
      tool("tool-glob", { input: { pattern: "**/*.ts", path: "src" }, output: {} }),
      tool("tool-grep", { state: "input-available", input: { pattern: "beta" } }),
    );

    expect(parts).toMatchObject([
      { type: "tool-SearchFiles", input: { pattern: "**/*.ts", path: "src" } },
      { type: "tool-SearchFiles", state: "input-available", input: { pattern: "beta" } },
    ]);
  });

  it("labels an overwrite as an edit and shows its real hunks", () => {
    const [part] = normalize(
      tool("tool-write", {
        input: { file_path: "notes.md", content: "two\n" },
        output: {
          type: "update",
          filePath: "notes.md",
          content: "two\n",
          structuredPatch: [
            { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: ["-one", "+two"] },
          ],
        },
      }),
    );

    expect(part?.type).toBe("tool-WriteFile");
    expect(changesOf(part)).toMatchObject([
      { path: "notes.md", status: "modified", additions: 1, deletions: 1 },
    ]);
  });

  it("never calls a write without a result kind a creation", () => {
    const [part] = normalize(
      tool("tool-write", { input: { file_path: "notes.md", content: "x\n" }, output: {} }),
    );

    expect(changesOf(part)).toStrictEqual([
      {
        path: "notes.md",
        status: "modified",
        patch: "",
        binary: false,
        additions: 0,
        deletions: 0,
      },
    ]);
  });

  it("keeps a write that is still running or failed without a change", () => {
    const parts = normalize(
      tool("tool-write", { state: "input-available", input: { file_path: "notes.md" } }),
      tool("tool-write", {
        state: "output-error",
        input: { file_path: "notes.md" },
        errorText: "EACCES",
      }),
    );

    expect(parts).toStrictEqual([
      {
        type: "tool-WriteFile",
        toolCallId: "tool-write-1",
        state: "input-available",
        input: { path: "notes.md" },
      },
      {
        type: "tool-WriteFile",
        toolCallId: "tool-write-1",
        state: "output-error",
        input: { path: "notes.md" },
        errorText: "EACCES",
      },
    ]);
  });

  it("falls back to a snippet diff when an edit has no hunk positions", () => {
    const [part] = normalize(
      tool("tool-edit", {
        input: { file_path: "notes.md", old_string: "alpha", new_string: "beta\ngamma" },
        output: { filePath: "notes.md", structuredPatch: [] },
      }),
    );

    expect(changesOf(part)).toStrictEqual([
      {
        path: "notes.md",
        status: "modified",
        patch: [
          "diff --git a/notes.md b/notes.md",
          "--- a/notes.md",
          "+++ b/notes.md",
          "@@ -1,1 +1,2 @@",
          "-alpha",
          "+beta",
          "+gamma",
        ].join("\n"),
        binary: false,
        additions: 2,
        deletions: 1,
        snippet: true,
      },
    ]);
  });

  it("reports a failed edit with the harness's error", () => {
    const [part] = normalize(
      tool("tool-edit", {
        state: "output-error",
        input: { file_path: "notes.md", old_string: "a", new_string: "b" },
        errorText: "String to replace not found in file.",
      }),
    );

    expect(part).toStrictEqual({
      type: "tool-EditFile",
      toolCallId: "tool-edit-1",
      state: "output-error",
      input: { path: "notes.md" },
      errorText: "String to replace not found in file.",
    });
  });

  it("names a patch by what it did to every file", () => {
    const parts = normalize(
      patch("*** Delete File: a.txt", "*** Delete File: b.txt"),
      patch("*** Add File: c.txt", "+c", "*** Update File: d.txt", "@@", "-d", "+D"),
    );

    expect(parts.map(({ type }) => type)).toStrictEqual(["tool-DeleteFile", "tool-EditFile"]);
    expect(changesOf(parts[1])?.map(({ path, status }) => [path, status])).toStrictEqual([
      ["c.txt", "created"],
      ["d.txt", "modified"],
    ]);
    expect(parts[1]).not.toHaveProperty("input");
  });

  it("reports a patch Codex could not apply as a failed edit", () => {
    const [part] = normalize(
      tool("tool-apply_patch", {
        input: "*** Begin Patch\n*** Update File: a.txt\n@@\n-x\n+y\n*** End Patch\n",
        output: "Exit code: 1\nOutput:\nFailed to find expected lines",
      }),
    );

    expect(part).toStrictEqual({
      type: "tool-EditFile",
      toolCallId: "tool-apply_patch-1",
      state: "output-error",
      input: { path: "a.txt" },
      errorText: "Exit code: 1\nOutput:\nFailed to find expected lines",
    });
  });

  it("reports a patch Codex could not apply from its preview, leaving the text to the detail", () => {
    const [part] = previewOf(
      tool("tool-apply_patch", {
        input: "*** Begin Patch\n*** Update File: a.txt\n@@\n-x\n+y\n*** End Patch\n",
        output: "Exit code: 1\nOutput:\nFailed to find expected lines",
      }),
    );

    expect(part).toStrictEqual({
      type: "tool-EditFile",
      toolCallId: "tool-apply_patch-1",
      state: "output-error",
      input: { path: "a.txt" },
    });
  });

  it("names a renamed file by both paths from the patch and from its preview", () => {
    const moved = patch("*** Update File: old.ts", "*** Move to: new.ts", "@@", "-a", "+b");
    const identity = (part: ViewPart | undefined) =>
      changesOf(part)?.map(({ path, previousPath, status }) => [path, previousPath, status]);

    expect(identity(normalize(moved)[0])).toStrictEqual([["new.ts", "old.ts", "renamed"]]);
    expect(identity(previewOf(moved)[0])).toStrictEqual([["new.ts", "old.ts", "renamed"]]);
  });

  it("shows an edit's preview with line counts the detail turns into a diff", () => {
    const [part] = previewOf(
      tool("tool-edit", {
        input: { file_path: "notes.md", old_string: "alpha", new_string: "beta\ngamma" },
        output: { filePath: "notes.md", structuredPatch: [] },
      }),
    );

    expect(changesOf(part)).toStrictEqual([
      {
        path: "notes.md",
        status: "modified",
        binary: false,
        additions: 2,
        deletions: 1,
        hasHunks: true,
      },
    ]);
  });

  it("hides the file notices a patch already shows, including both sides of a move", () => {
    const parts = folded(
      patch("*** Update File: old.ts", "*** Move to: new.ts", "@@", "-a", "+b"),
      fileNotice("delete", "old.ts"),
      fileNotice("create", "/reintersect/sandbox/new.ts"),
      fileNotice("modify", "./old.ts"),
    );

    expect(parts.map(({ type }) => type)).toStrictEqual(["tool-EditFile"]);
  });

  it("keeps a file notice whose status the patch does not cover", () => {
    const parts = folded(patch("*** Add File: a.txt", "+a"), fileNotice("delete", "a.txt"));

    expect(parts.map(({ type }) => type)).toStrictEqual(["tool-CreateFile", "tool-DeleteFile"]);
  });

  it("shows a file notice with no patch behind it by path alone", () => {
    const [part] = normalize(fileNotice("modify", "notes.md"));

    expect(part).toStrictEqual({
      type: "tool-EditFile",
      toolCallId: "file-change-modify-notes.md",
      state: "output-available",
      input: { path: "notes.md" },
      output: {
        changes: [
          {
            path: "notes.md",
            status: "modified",
            patch: "",
            binary: false,
            additions: 0,
            deletions: 0,
          },
        ],
        summary: "Edited notes.md",
      },
    });
  });
});
