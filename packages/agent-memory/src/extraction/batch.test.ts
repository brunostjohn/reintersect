import type { MemoryBatchCandidate } from "./batch";
import { Array } from "effect";
import { describe, expect, it } from "vitest";
import { memoryBatchIssues } from "./batch";
import {
  MAX_MEMORIES_PER_RUN,
  MAX_MEMORIES_PER_SCOPE_PER_RUN,
  MAX_REPOSITORY_MEMORIES_PER_RUN,
} from "./schemas";

const candidate = (overrides: Partial<MemoryBatchCandidate>): MemoryBatchCandidate => ({
  index: 0,
  scopeKey: "member:m1",
  scopeKind: "member",
  contentHash: "hash-1",
  salience: "useful",
  text: "Bruno ships the rewrite in the week of 14 September 2026.",
  ...overrides,
});

const noStoredMemories = { currentHashKeys: new Set<string>(), forgottenHashes: new Set<string>() };

const codesByIndex = (issues: ReturnType<typeof memoryBatchIssues>) =>
  Array.map(issues, (entry) => [entry.index, entry.issue.code] as const);

describe("memoryBatchIssues", () => {
  it("keeps the longest of two identical memories in one scope", () => {
    const issues = memoryBatchIssues({
      candidates: [
        candidate({ index: 0, text: "Bruno ships." }),
        candidate({ index: 1, text: "Bruno ships the rewrite this week." }),
      ],
      ...noStoredMemories,
    });

    expect(codesByIndex(issues)).toStrictEqual([[0, "duplicate_in_batch"]]);
  });

  it("keeps the same statement in a different scope", () => {
    expect(
      memoryBatchIssues({
        candidates: [
          candidate({ index: 0 }),
          candidate({ index: 1, scopeKey: "workspace", scopeKind: "workspace" }),
        ],
        ...noStoredMemories,
      }),
    ).toStrictEqual([]);
  });

  it("drops a statement a current memory already carries in that scope", () => {
    const issues = memoryBatchIssues({
      candidates: [candidate({ index: 0 })],
      currentHashKeys: new Set(["member:m1:hash-1"]),
      forgottenHashes: new Set(),
    });

    expect(codesByIndex(issues)).toStrictEqual([[0, "duplicate_of_existing"]]);
  });

  it("keeps a statement a current memory carries in another scope", () => {
    expect(
      memoryBatchIssues({
        candidates: [candidate({ index: 0 })],
        currentHashKeys: new Set(["workspace:hash-1"]),
        forgottenHashes: new Set(),
      }),
    ).toStrictEqual([]);
  });

  it("drops a statement someone forgot in any scope", () => {
    const issues = memoryBatchIssues({
      candidates: [candidate({ index: 0, scopeKey: "workspace", scopeKind: "workspace" })],
      currentHashKeys: new Set(),
      forgottenHashes: new Set(["hash-1"]),
    });

    expect(codesByIndex(issues)).toStrictEqual([[0, "blocked_by_forget"]]);
  });

  it("caps one scope per run", () => {
    const candidates = Array.makeBy(MAX_MEMORIES_PER_SCOPE_PER_RUN + 2, (index) =>
      candidate({ index, contentHash: `hash-${index}` }),
    );

    expect(codesByIndex(memoryBatchIssues({ candidates, ...noStoredMemories }))).toStrictEqual([
      [MAX_MEMORIES_PER_SCOPE_PER_RUN, "scope_cap"],
      [MAX_MEMORIES_PER_SCOPE_PER_RUN + 1, "scope_cap"],
    ]);
  });

  it("caps the memories one run records across every scope", () => {
    const candidates = Array.makeBy(MAX_MEMORIES_PER_RUN + 1, (index) =>
      candidate({
        index,
        contentHash: `hash-${index}`,
        scopeKey: index % 2 === 0 ? "member:m1" : "workspace",
        scopeKind: index % 2 === 0 ? "member" : "workspace",
      }),
    );

    expect(codesByIndex(memoryBatchIssues({ candidates, ...noStoredMemories }))).toStrictEqual([
      [MAX_MEMORIES_PER_RUN, "run_cap"],
    ]);
  });

  it("spends the last run place on the most salient memory", () => {
    const candidates = Array.makeBy(MAX_MEMORIES_PER_RUN + 1, (index) =>
      candidate({
        index,
        contentHash: `hash-${index}`,
        salience: index === 0 ? "detail" : "useful",
        scopeKey: index % 2 === 0 ? "member:m1" : "workspace",
        scopeKind: index % 2 === 0 ? "member" : "workspace",
      }),
    );

    expect(codesByIndex(memoryBatchIssues({ candidates, ...noStoredMemories }))).toStrictEqual([
      [0, "run_cap"],
    ]);
  });

  it("caps repository memories across every repository", () => {
    const candidates = Array.makeBy(MAX_REPOSITORY_MEMORIES_PER_RUN + 1, (index) =>
      candidate({
        index,
        contentHash: `hash-${index}`,
        scopeKind: "repository",
        scopeKey: `repository:r${index % 2}`,
      }),
    );

    expect(codesByIndex(memoryBatchIssues({ candidates, ...noStoredMemories }))).toStrictEqual([
      [MAX_REPOSITORY_MEMORIES_PER_RUN, "repository_cap"],
    ]);
  });

  it("keeps the more salient of two identical memories in one scope", () => {
    const issues = memoryBatchIssues({
      candidates: [
        candidate({ index: 0, text: "Bruno ships the rewrite in the week of 14 September 2026." }),
        candidate({ index: 1, salience: "core", text: "Bruno ships the rewrite." }),
      ],
      ...noStoredMemories,
    });

    expect(codesByIndex(issues)).toStrictEqual([[0, "duplicate_in_batch"]]);
  });

  it("spends the last cap place on the most salient memory", () => {
    const candidates = [
      ...Array.makeBy(MAX_MEMORIES_PER_SCOPE_PER_RUN, (index) =>
        candidate({ index, contentHash: `hash-${index}` }),
      ),
      candidate({
        index: MAX_MEMORIES_PER_SCOPE_PER_RUN,
        contentHash: "hash-core",
        salience: "core",
      }),
    ];

    expect(codesByIndex(memoryBatchIssues({ candidates, ...noStoredMemories }))).toStrictEqual([
      [MAX_MEMORIES_PER_SCOPE_PER_RUN - 1, "scope_cap"],
    ]);
  });

  it("drops the least salient repository memory first", () => {
    const candidates = [
      ...Array.makeBy(MAX_REPOSITORY_MEMORIES_PER_RUN, (index) =>
        candidate({
          index,
          contentHash: `hash-${index}`,
          salience: "detail",
          scopeKind: "repository",
          scopeKey: "repository:r0",
        }),
      ),
      candidate({
        index: MAX_REPOSITORY_MEMORIES_PER_RUN,
        contentHash: "hash-core",
        salience: "core",
        scopeKind: "repository",
        scopeKey: "repository:r0",
      }),
    ];

    expect(codesByIndex(memoryBatchIssues({ candidates, ...noStoredMemories }))).toStrictEqual([
      [MAX_REPOSITORY_MEMORIES_PER_RUN - 1, "repository_cap"],
    ]);
  });

  it("does not spend cap room on a dropped duplicate", () => {
    const candidates = [
      ...Array.makeBy(MAX_MEMORIES_PER_SCOPE_PER_RUN, (index) =>
        candidate({ index, contentHash: `hash-${index}` }),
      ),
      candidate({ index: MAX_MEMORIES_PER_SCOPE_PER_RUN, contentHash: "hash-0" }),
    ];

    expect(codesByIndex(memoryBatchIssues({ candidates, ...noStoredMemories }))).toStrictEqual([
      [MAX_MEMORIES_PER_SCOPE_PER_RUN, "duplicate_in_batch"],
    ]);
  });
});
