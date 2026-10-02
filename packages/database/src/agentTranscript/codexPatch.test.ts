import { Option } from "effect";
import { describe, expect, it } from "vitest";
import {
  codexFileChangeOf,
  codexPatchCoverageKeys,
  codexPatchSections,
  coversFileChange,
  parseCodexPatch,
} from "./codexPatch.ts";

const envelope = (...lines: string[]) =>
  ["*** Begin Patch", ...lines, "*** End Patch", ""].join("\n");

describe("codexPatchSections", () => {
  it("reads one section per file operation, keeping the move target", () => {
    const sections = codexPatchSections(
      envelope(
        "*** Add File: docs/new.md",
        "+hello",
        "*** Update File: src/old.ts",
        "*** Move to: src/new.ts",
        "@@ export const",
        "-a",
        "+b",
        "*** Delete File: stale.txt",
      ),
    );

    expect(sections).toStrictEqual([
      { operation: "Add", path: "docs/new.md", lines: ["+hello"] },
      {
        operation: "Update",
        path: "src/old.ts",
        movePath: "src/new.ts",
        lines: ["@@ export const", "-a", "+b"],
      },
      { operation: "Delete", path: "stale.txt", lines: [] },
    ]);
  });

  it("ignores the envelope markers, an end-of-file marker and carriage returns", () => {
    const sections = codexPatchSections(
      "*** Begin Patch\r\n*** Update File: a.txt\r\n@@\r\n-x\r\n+y\r\n*** End of File\r\n*** End Patch\r\n",
    );

    expect(sections).toStrictEqual([
      { operation: "Update", path: "a.txt", lines: ["@@", "-x", "+y"] },
    ]);
  });

  it("keeps a blank line inside a hunk as an empty context line", () => {
    const [section] = codexPatchSections(
      envelope("*** Update File: a.txt", "@@", " first", "", "-second", "+second!"),
    );

    expect(section?.lines).toStrictEqual(["@@", " first", " ", "-second", "+second!"]);
  });

  it("finds nothing in text that is not a patch", () => {
    expect(codexPatchSections("just some words")).toStrictEqual([]);
    expect(codexPatchSections(envelope("*** Rename File: a.txt"))).toStrictEqual([]);
  });
});

describe("parseCodexPatch", () => {
  it("counts each file's added and removed lines in envelope order", () => {
    expect(
      parseCodexPatch(
        envelope(
          "*** Add File: one.md",
          "+1",
          "+2",
          "*** Update File: two.md",
          "@@ function one",
          " keep",
          "-old one",
          "+new one",
          "@@ function two",
          "-old two",
          "+new two",
          "+another",
          "*** Delete File: three.md",
        ),
      ),
    ).toStrictEqual([
      { operation: "Add", path: "one.md", additions: 2, deletions: 0 },
      { operation: "Update", path: "two.md", additions: 3, deletions: 2 },
      { operation: "Delete", path: "three.md", additions: 0, deletions: 0 },
    ]);
  });

  it("keeps a move target and drops the lines", () => {
    expect(
      parseCodexPatch(envelope("*** Update File: c.txt", "*** Move to: d.txt", "@@", "-x", "+y")),
    ).toStrictEqual([
      { operation: "Update", path: "c.txt", movePath: "d.txt", additions: 1, deletions: 1 },
    ]);
  });

  it("reads a partial envelope while it streams", () => {
    expect(parseCodexPatch("*** Begin Patch\n*** Add File: spike-notes.md\n+al")).toStrictEqual([
      { operation: "Add", path: "spike-notes.md", additions: 1, deletions: 0 },
    ]);
  });
});

describe("codexPatchCoverageKeys", () => {
  it("covers the file change events each operation produces", () => {
    expect(
      codexPatchCoverageKeys(
        envelope(
          "*** Add File: ./docs/new.md",
          "+hello",
          "*** Update File: src/a.ts",
          "@@",
          "-a",
          "+b",
          "*** Delete File: stale.txt",
        ),
      ),
    ).toStrictEqual([
      "patch:create:docs/new.md",
      "patch:modify:src/a.ts",
      "patch:delete:stale.txt",
    ]);
  });

  it("covers both ends of a move", () => {
    expect(
      codexPatchCoverageKeys(envelope("*** Update File: a.txt", "*** Move to: b.txt")),
    ).toStrictEqual([
      "patch:modify:a.txt",
      "patch:delete:a.txt",
      "patch:modify:b.txt",
      "patch:create:b.txt",
    ]);
  });

  it("lists a key once when a patch touches a file twice", () => {
    expect(
      codexPatchCoverageKeys(
        envelope("*** Update File: a.txt", "@@", "-a", "+b", "*** Update File: a.txt", "@@"),
      ),
    ).toStrictEqual(["patch:modify:a.txt"]);
  });
});

describe("coversFileChange", () => {
  it("matches the same event on the same file, relative or absolute", () => {
    expect(
      coversFileChange("patch:create:spike-notes.md", {
        event: "create",
        path: "spike-notes.md",
      }),
    ).toBe(true);
    expect(
      coversFileChange("patch:modify:src/a.ts", {
        event: "modify",
        path: "/reintersect/sandbox/src/a.ts",
      }),
    ).toBe(true);
    expect(
      coversFileChange("patch:modify:/reintersect/sandbox/src/a.ts", {
        event: "modify",
        path: "./src/a.ts",
      }),
    ).toBe(true);
  });

  it("never matches another event, another file or a shared file name", () => {
    expect(coversFileChange("patch:create:a.txt", { event: "modify", path: "a.txt" })).toBe(false);
    expect(coversFileChange("patch:modify:a.txt", { event: "modify", path: "b.txt" })).toBe(false);
    expect(coversFileChange("patch:modify:x/a.ts", { event: "modify", path: "y/a.ts" })).toBe(
      false,
    );
    expect(coversFileChange("patch:modify:data.ts", { event: "modify", path: "metadata.ts" })).toBe(
      false,
    );
    expect(coversFileChange("k1.k2", { event: "modify", path: "k2" })).toBe(false);
  });
});

describe("codexFileChangeOf", () => {
  it("decodes a file change notice and rejects anything else", () => {
    expect(codexFileChangeOf({ event: "delete", path: "a.txt" })).toStrictEqual(
      Option.some({ event: "delete", path: "a.txt" }),
    );
    expect(codexFileChangeOf({ event: "rename", path: "a.txt" })).toStrictEqual(Option.none());
    expect(codexFileChangeOf(undefined)).toStrictEqual(Option.none());
  });
});
