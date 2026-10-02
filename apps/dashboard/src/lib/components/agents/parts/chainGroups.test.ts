import type { ChainRenderItem, CountedLabelParts, GroupedCodingPart } from "./chainGroups";
import type { CodingToolPart, CodingToolState } from "./codingActivity";
import type { ChainPart, IndexedChainPart, ViewChainPart } from "./types";
import { describe, expect, it } from "vitest";
import {
  commandGroupLabel,
  commandGroupLabelParts,
  distinctReadPaths,
  explorationGroupLabel,
  explorationGroupLabelParts,
  groupCodingChainParts,
  isMutationGroupOngoing,
  isReadGroupOngoing,
  mutationGroupLabel,
  mutationGroupLabelParts,
  pendingMutationPaths,
  pooledFileChanges,
  pooledLineTotals,
  readGroupLabel,
  readGroupLabelParts,
} from "./chainGroups";
import { previewOf } from "./chainPreviewFixtures";
import { getCodingToolPart } from "./codingActivity";
import { browserGroupLabelParts } from "./codingBrowserActivity";
import { getCodingActivityLabel } from "./codingLabels";
import { codingChainParts, codingGroupShowcases } from "./codingShowcaseFixtures";

const chainPart = (value: unknown) => value as ChainPart;

const read = (path: string, state: CodingToolState = "output-available") =>
  chainPart({ type: "tool-ReadFile", state, toolCallId: `read-${path}`, input: { path } });

const command = (
  cmd: string,
  status = "completed",
  exitCode = 0,
  state: CodingToolState = "output-available",
) =>
  chainPart({
    type: "tool-RunCommand",
    state,
    toolCallId: `cmd-${cmd}`,
    input: { command: cmd },
    output: {
      commandId: `id-${cmd}`,
      command: cmd,
      status,
      exitCode,
      startedAt: "2026-09-03T10:00:00.000Z",
    },
  });

const list = (path: string, state: CodingToolState = "output-available") =>
  chainPart({ type: "tool-ListFiles", state, toolCallId: `list-${path}`, input: { path } });

const search = (query: string) =>
  chainPart({
    type: "tool-SearchFiles",
    state: "output-available",
    toolCallId: `search-${query}`,
    input: { query },
    output: { matches: [] },
  });

interface MutationOptions {
  tool?: "EditFile" | "CreateFile" | "WriteFile";
  state?: CodingToolState;
  status?: string;
  additions?: number;
  deletions?: number;
}

const edit = (path: string, options?: MutationOptions) => {
  const state = options?.state ?? "output-available";
  const tool = options?.tool ?? "EditFile";
  const output = {
    summary: `Edited ${path}`,
    changes: [
      {
        path,
        status: options?.status ?? "modified",
        patch: "@@ -1 +1 @@\n-old\n+new",
        binary: false,
        additions: options?.additions ?? 1,
        deletions: options?.deletions ?? 0,
      },
    ],
  };

  return chainPart({
    type: `tool-${tool}`,
    state,
    toolCallId: `${tool}-${state}-${path}`,
    input: { path },
    ...(state === "output-available" ? { output } : {}),
  });
};

const create = (path: string, options?: Omit<MutationOptions, "tool" | "status">) =>
  edit(path, { ...options, tool: "CreateFile", status: "created" });

const browser = (
  name: string,
  input: Record<string, unknown> = {},
  state: CodingToolState = "output-available",
) =>
  chainPart({
    type: `tool-${name}`,
    state,
    toolCallId: `${name}-${state}-${JSON.stringify(input)}`,
    input,
    ...(state === "output-available" ? { output: { url: "http://127.0.0.1:5173/" } } : {}),
  });

const reasoning = () => chainPart({ type: "reasoning", text: "thinking", state: "done" });

const todos = (type = "tool-SetTodos") =>
  chainPart({ type, state: "output-available", toolCallId: `${type}-todos`, input: { todos: [] } });

const kindsOf = (parts: ChainPart[]) =>
  groupCodingChainParts(indexed(parts)).map((item) =>
    item.kind === "part" ? item.part.type : `${item.kind}:${item.parts.length}`,
  );

const indexed = (parts: ChainPart[]): IndexedChainPart[] =>
  parts.map((part, partIndex) => ({ part, partIndex }));

describe("groupCodingChainParts", () => {
  it("collapses settled browser steps and keeps screenshots and failures apart", () => {
    const items = groupCodingChainParts(
      indexed([
        browser("BrowserNavigate", { url: "http://127.0.0.1:5173/" }),
        browser("BrowserSnapshot"),
        browser("BrowserClick", { element: "Sign in" }),
        browser("BrowserScreenshot"),
        browser("BrowserConsoleMessages"),
        browser("BrowserClick", { element: "Stale" }, "output-error"),
        browser("BrowserSnapshot"),
        browser("BrowserClick", { element: "Save" }, "input-available"),
      ]),
    );

    expect(items.map((item) => item.kind)).toEqual([
      "browser",
      "part",
      "part",
      "part",
      "part",
      "part",
    ]);
    expect(items[0]?.kind === "browser" && items[0].parts.length).toBe(3);
    expect(items[1]?.kind === "part" && items[1].part.type).toBe("tool-BrowserScreenshot");
  });

  it("labels a browser group by its step count", () => {
    const items = groupCodingChainParts(
      indexed([browser("BrowserNavigate"), browser("BrowserSnapshot"), read("a.ts")]),
    );
    const [group] = items;

    expect(group?.kind === "browser" && browserGroupLabelParts(group.parts)).toEqual({
      before: "Used the browser ·",
      count: 2,
      after: "steps",
    });
  });

  it("groups consecutive reads and leaves a single read alone", () => {
    const items = groupCodingChainParts(
      indexed([read("a.ts"), read("b.ts"), reasoning(), read("c.ts")]),
    );

    expect(items.map((item) => item.kind)).toEqual(["reads", "part", "part"]);
    expect(items[0]?.kind === "reads" && items[0].parts.length).toBe(2);
    expect(items[0]?.partIndex).toBe(0);
  });

  it("keeps reads grouped across interleaved list and search parts", () => {
    const items = groupCodingChainParts(
      indexed([read("a.ts"), search("query"), read("b.ts"), read("c.ts")]),
    );

    expect(items.map((item) => item.kind)).toEqual(["reads", "part"]);
    expect(items[0]?.kind === "reads" && items[0].parts.length).toBe(3);
    expect(items[1]?.kind === "part" && items[1].part.type).toBe("tool-SearchFiles");
  });

  it("groups a run of consecutive searches with no reads around them", () => {
    const items = groupCodingChainParts(
      indexed([search("onkeydown"), search("keydown"), search("toast."), search("confetti")]),
    );

    expect(items.map((item) => item.kind)).toEqual(["exploration"]);
    expect(items[0]?.kind === "exploration" && items[0].parts.length).toBe(4);
    expect(items[0]?.partIndex).toBe(0);
  });

  it("groups mixed list and search exploration together", () => {
    const items = groupCodingChainParts(
      indexed([list("apps/dashboard"), search("onkeydown"), search("keydown")]),
    );

    expect(items.map((item) => item.kind)).toEqual(["exploration"]);
    expect(items[0]?.kind === "exploration" && items[0].parts.length).toBe(3);
  });

  it("leaves a lone exploration part ungrouped", () => {
    const items = groupCodingChainParts(indexed([list("apps/dashboard"), reasoning()]));

    expect(items.map((item) => item.kind)).toEqual(["part", "part"]);
  });

  it("groups exploration deferred out of a read run", () => {
    const items = groupCodingChainParts(
      indexed([read("a.ts"), search("one"), search("two"), read("b.ts")]),
    );

    expect(items.map((item) => item.kind)).toEqual(["reads", "exploration"]);
    expect(items[1]?.kind === "exploration" && items[1].parts.length).toBe(2);
  });

  it("names the exploration group by its composition", () => {
    const [searches] = groupCodingChainParts(indexed([search("one"), search("two")]));
    const [lists] = groupCodingChainParts(indexed([list("a"), list("b")]));
    const [mixed] = groupCodingChainParts(indexed([list("a"), search("two")]));

    expect(searches?.kind === "exploration" && explorationGroupLabel(searches.parts)).toBe(
      "Searched files for 2 patterns.",
    );
    expect(lists?.kind === "exploration" && explorationGroupLabel(lists.parts)).toBe(
      "Listed 2 directories.",
    );
    expect(mixed?.kind === "exploration" && explorationGroupLabel(mixed.parts)).toBe(
      "Explored 2 paths.",
    );
  });

  it("groups consecutive successful commands", () => {
    const items = groupCodingChainParts(
      indexed([command("pnpm lint"), command("pnpm test"), command("pnpm build")]),
    );

    expect(items.map((item) => item.kind)).toEqual(["commands"]);
    expect(items[0]?.kind === "commands" && items[0].parts.length).toBe(3);
    expect(items[0]?.kind === "commands" && commandGroupLabel(items[0].parts)).toBe(
      "Ran 3 commands.",
    );
  });

  it("keeps a failed or running command out of the group", () => {
    const failed = groupCodingChainParts(
      indexed([command("pnpm lint"), command("pnpm test", "failed", 1), command("pnpm build")]),
    );
    const running = groupCodingChainParts(
      indexed([command("pnpm lint"), command("pnpm dev", "running"), command("pnpm build")]),
    );

    expect(failed.map((item) => item.kind)).toEqual(["part", "part", "part"]);
    expect(running.map((item) => item.kind)).toEqual(["part", "part", "part"]);
  });

  it("keeps a nonzero exit out of the command group", () => {
    const items = groupCodingChainParts(
      indexed([command("pnpm a"), command("pnpm b", "completed", 2)]),
    );

    expect(items.map((item) => item.kind)).toEqual(["part", "part"]);
  });

  it("keeps read, edit and command runs grouped across todo rows and places them after", () => {
    expect(
      kindsOf([read("a.ts"), todos(), read("b.ts"), todos("tool-TodoWrite"), read("c.ts")]),
    ).toEqual(["reads:3", "tool-SetTodos", "tool-TodoWrite"]);
    expect(kindsOf([edit("a.ts"), todos("tool-MarkTodoDone"), edit("b.ts")])).toEqual([
      "mutations:2",
      "tool-MarkTodoDone",
    ]);
    expect(
      kindsOf([command("pnpm lint"), todos("tool-UpdateTodoStatus"), command("pnpm test")]),
    ).toEqual(["commands:2", "tool-UpdateTodoStatus"]);
  });

  it("keeps todo rows where they fall between unrelated steps", () => {
    expect(
      kindsOf([todos("tool-AddTodo"), read("a.ts"), reasoning(), todos(), read("b.ts")]),
    ).toEqual(["tool-AddTodo", "tool-ReadFile", "reasoning", "tool-SetTodos", "tool-ReadFile"]);
    expect(kindsOf([read("a.ts"), read("b.ts"), todos(), edit("c.ts"), edit("d.ts")])).toEqual([
      "reads:2",
      "tool-SetTodos",
      "mutations:2",
    ]);
  });

  it("keeps a failed search out of an exploration run", () => {
    const failed = chainPart({
      type: "tool-SearchFiles",
      state: "output-error",
      toolCallId: "search-failed",
      input: { query: "broken(" },
      errorText: "regex parse error",
    });

    expect(kindsOf([search("one"), failed, search("two"), search("three")])).toEqual([
      "tool-SearchFiles",
      "tool-SearchFiles",
      "exploration:2",
    ]);
  });

  it("splits runs around failed and denied reads", () => {
    const items = groupCodingChainParts(
      indexed([
        read("a.ts"),
        read("b.ts"),
        read(".env", "output-error"),
        read("c.ts"),
        read("d.ts"),
      ]),
    );

    expect(items.map((item) => item.kind)).toEqual(["reads", "part", "reads"]);
    expect(items[1]?.kind === "part" && items[1].part.type).toBe("tool-ReadFile");
  });

  it("groups consecutive settled mutations and pools their changes", () => {
    const items = groupCodingChainParts(indexed([edit("a.ts"), edit("b.ts"), edit("c.ts")]));

    expect(items.map((item) => item.kind)).toEqual(["mutations"]);

    const [group] = items;

    if (group?.kind !== "mutations") throw new Error("expected a mutations group");

    const changes = pooledFileChanges(group.parts);

    expect(changes.map(({ change }) => change.path)).toEqual(["a.ts", "b.ts", "c.ts"]);
    expect(changes.map(({ partIndex }) => partIndex)).toEqual([0, 1, 2]);
    expect(pooledLineTotals(changes)).toEqual({ additions: 3, deletions: 0 });
  });

  it("groups a harness write with the edits around it", () => {
    const items = groupCodingChainParts(
      indexed([edit("a.ts", { tool: "WriteFile", status: "created" }), edit("b.ts")]),
    );

    expect(items.map((item) => item.kind)).toEqual(["mutations"]);

    const [group] = items;

    if (group?.kind !== "mutations") throw new Error("expected a mutations group");

    expect(pooledFileChanges(group.parts).map(({ operation }) => operation)).toEqual([
      "WriteFile",
      "EditFile",
    ]);
  });

  it("does not group a lone mutation and breaks mutation runs on reads", () => {
    const items = groupCodingChainParts(indexed([edit("a.ts"), read("b.ts"), edit("c.ts")]));

    expect(items.map((item) => item.kind)).toEqual(["part", "part", "part"]);
  });

  it("folds a still-streaming edit into the settled run", () => {
    const items = groupCodingChainParts(
      indexed([edit("a.ts"), edit("b.ts", { state: "input-streaming" })]),
    );

    expect(items.map((item) => item.kind)).toEqual(["mutations"]);
    expect(items[0]?.kind === "mutations" && items[0].parts.length).toBe(2);
  });

  it("splits mutation runs around failed edits", () => {
    const items = groupCodingChainParts(
      indexed([
        edit("a.ts"),
        edit("b.ts"),
        edit(".env", { state: "output-error" }),
        edit("c.ts"),
        edit("d.ts", { state: "input-available" }),
      ]),
    );

    expect(items.map((item) => item.kind)).toEqual(["mutations", "part", "mutations"]);
    expect(items[1]?.kind === "part" && items[1].part.type).toBe("tool-EditFile");
  });

  it("streams a still-reading run as ongoing", () => {
    const items = groupCodingChainParts(indexed([read("a.ts"), read("b.ts", "input-streaming")]));
    const [group] = items;

    if (group?.kind !== "reads") throw new Error("expected a reads group");

    expect(isReadGroupOngoing(group.parts)).toBe(true);
    expect(readGroupLabel(group.parts)).toBe("Reading 2 files…");
  });
});

describe("read group labels", () => {
  it("dedupes repeated paths and pluralizes", () => {
    const items = groupCodingChainParts(indexed([read("a.ts"), read("a.ts")]));
    const [group] = items;

    if (group?.kind !== "reads") throw new Error("expected a reads group");

    expect(distinctReadPaths(group.parts)).toEqual(["a.ts"]);
    expect(readGroupLabel(group.parts)).toBe("Read 1 file.");
  });
});

const mutationGroup = (parts: ChainPart[]) => {
  const [group] = groupCodingChainParts(indexed(parts));

  if (group?.kind !== "mutations") throw new Error("expected a mutations group");

  return group.parts;
};

describe("mutation group labels", () => {
  it("says Edited when every change is a modification and Changed otherwise", () => {
    const edits = mutationGroup([edit("a.ts"), edit("b.ts"), edit("c.ts")]);
    const mixed = mutationGroup([edit("a.ts"), create("b.toml", { additions: 8 })]);

    expect(mutationGroupLabel(edits)).toBe("Edited 3 files.");
    expect(mutationGroupLabel(mixed)).toBe("Changed 2 files.");
  });

  it("counts distinct paths across settled and in-flight edits while ongoing", () => {
    const parts = mutationGroup([
      edit("a.ts", { additions: 4, deletions: 1 }),
      edit("b.ts", { additions: 2 }),
      edit("c.ts", { state: "input-available" }),
      edit("d.ts", { state: "input-streaming" }),
      edit("a.ts", { state: "input-streaming" }),
    ]);

    expect(isMutationGroupOngoing(parts)).toBe(true);
    expect(mutationGroupLabel(parts)).toBe("Editing 4 files…");
    expect(pooledLineTotals(pooledFileChanges(parts))).toEqual({ additions: 6, deletions: 1 });
  });

  it("says Changing while a run with a created file is still going", () => {
    const parts = mutationGroup([create("b.toml"), edit("c.ts", { state: "input-streaming" })]);

    expect(mutationGroupLabel(parts)).toBe("Changing 2 files…");
  });

  it("settles once every edit has landed", () => {
    const parts = mutationGroup([edit("a.ts"), edit("b.ts")]);

    expect(isMutationGroupOngoing(parts)).toBe(false);
    expect(mutationGroupLabel(parts)).toBe("Edited 2 files.");
  });
});

describe("pendingMutationPaths", () => {
  it("lists in-flight paths that have not landed in a settled output", () => {
    const parts = mutationGroup([
      edit("a.ts"),
      edit("a.ts", { state: "input-streaming" }),
      edit("b.ts", { state: "input-available" }),
      edit("b.ts", { state: "input-streaming" }),
    ]);

    expect(pendingMutationPaths(parts)).toEqual(["b.ts"]);
  });

  it("is empty once the run has settled", () => {
    expect(pendingMutationPaths(mutationGroup([edit("a.ts"), edit("b.ts")]))).toEqual([]);
  });
});

const groupedParts = (parts: ChainPart[]) => {
  const [group] = groupCodingChainParts(indexed(parts));

  if (group === undefined || group.kind === "part") throw new Error("expected a grouped item");

  return group.parts;
};

describe("mounted attachment paths", () => {
  it("lists and counts a mounted attachment by its file name", () => {
    const mounted =
      "/mnt/reintersect-attachments/nk7q2m0lb8xw4c1jd93hfz6v/tz9wq3k1m7x5c0bd82jvhr4n-brief.pdf";
    const parts = groupedParts([read(mounted), read(mounted), read("src/index.ts")]);

    expect(distinctReadPaths(parts)).toEqual(["brief.pdf", "src/index.ts"]);
    expect(readGroupLabel(parts)).toBe("Read 2 files.");
  });
});

describe("counted label parts", () => {
  it("splits a read label around its count", () => {
    expect(readGroupLabelParts(groupedParts([read("a.ts"), read("b.ts")]))).toEqual({
      before: "Read",
      count: 2,
      after: "files.",
    });
    expect(
      readGroupLabelParts(groupedParts([read("a.ts"), read("b.ts", "input-streaming")])),
    ).toEqual({ before: "Reading", count: 2, after: "files…" });
  });

  it("splits a mutation label around its count", () => {
    expect(mutationGroupLabelParts(mutationGroup([edit("a.ts"), edit("b.ts")]))).toEqual({
      before: "Edited",
      count: 2,
      after: "files.",
    });
    expect(
      mutationGroupLabelParts(mutationGroup([create("b.toml"), edit("c.ts", { additions: 2 })])),
    ).toEqual({ before: "Changed", count: 2, after: "files." });
  });

  it("splits a command label around its count", () => {
    expect(
      commandGroupLabelParts(groupedParts([command("pnpm lint"), command("pnpm test")])),
    ).toEqual({ before: "Ran", count: 2, after: "commands." });
  });

  it("has no exploration count until the run settles", () => {
    const ongoing = groupedParts([list("a", "input-streaming"), list("b")]);

    expect(explorationGroupLabelParts(ongoing)).toBeUndefined();
    expect(explorationGroupLabel(ongoing)).toBe("Listing directories…");
    expect(explorationGroupLabelParts(groupedParts([search("one"), search("two")]))).toEqual({
      before: "Searched files for",
      count: 2,
      after: "patterns.",
    });
  });

  it("rebuilds every settled label from its parts", () => {
    const reads = groupedParts([read("a.ts"), read("b.ts")]);
    const mutations = mutationGroup([edit("a.ts"), edit("b.ts"), edit("c.ts")]);
    const commands = groupedParts([command("pnpm lint"), command("pnpm test")]);
    const explorations = groupedParts([list("a"), list("b")]);

    const rebuild = ({ before, count, after }: CountedLabelParts) => `${before} ${count} ${after}`;

    expect(rebuild(readGroupLabelParts(reads))).toBe(readGroupLabel(reads));
    expect(rebuild(mutationGroupLabelParts(mutations))).toBe(mutationGroupLabel(mutations));
    expect(rebuild(commandGroupLabelParts(commands))).toBe(commandGroupLabel(commands));
    expect(
      rebuild(explorationGroupLabelParts(explorations) ?? { before: "", count: 0, after: "" }),
    ).toBe(explorationGroupLabel(explorations));
  });
});

const countedText = ({ before, count, after }: CountedLabelParts) => `${before} ${count} ${after}`;

const GROUP_LABELS = {
  reads: readGroupLabel,
  mutations: (parts) =>
    `${mutationGroupLabel(parts)} ${JSON.stringify(pooledLineTotals(pooledFileChanges(parts)))}`,
  exploration: explorationGroupLabel,
  commands: commandGroupLabel,
  browser: (parts) => countedText(browserGroupLabelParts(parts)),
} satisfies Record<
  Exclude<ChainRenderItem["kind"], "part">,
  (parts: ReadonlyArray<GroupedCodingPart>) => string
>;

const partLabel = (part: ViewChainPart) => {
  const codingPart = getCodingToolPart(part);

  return codingPart && getCodingActivityLabel(codingPart);
};

const collapsedRows = (parts: IndexedChainPart[]) =>
  groupCodingChainParts(parts).map((item) => ({
    kind: item.kind,
    partIndex: item.partIndex,
    label: item.kind === "part" ? partLabel(item.part) : GROUP_LABELS[item.kind](item.parts),
  }));

const chainShowcases: ReadonlyArray<{ title: string; parts: ReadonlyArray<CodingToolPart> }> = [
  { title: "Conversation chain", parts: codingChainParts },
  ...codingGroupShowcases,
];

describe("preview parity", () => {
  it.each(chainShowcases)("groups and labels $title identically from previews", ({ parts }) => {
    const full = indexed(parts.map(chainPart));
    const previews = full.map(({ part, partIndex }) => ({
      part: previewOf(part, partIndex),
      partIndex,
    }));

    expect(collapsedRows(previews)).toEqual(collapsedRows(full));
  });
});
