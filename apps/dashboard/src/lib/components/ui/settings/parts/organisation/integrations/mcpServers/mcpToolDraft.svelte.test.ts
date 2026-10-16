import type { McpToolDraftSource } from "./mcpToolDraft.svelte";
import { describe, expect, it } from "vitest";
import { McpToolDraft } from "./mcpToolDraft.svelte";
import { mcpToolsOf } from "./mcpTools";

const SNAPSHOT_AT = Date.UTC(2026, 9, 3, 9, 0, 0);

const storedTool = (
  name: string,
  consented: unknown = { readOnly: false, destructive: false },
) => ({
  name,
  inputSchema: { type: "object" },
  annotations: { readOnlyHint: false, destructiveHint: false },
  consented,
  approval: "default",
});

const sourceOf = (allowlist: ReadonlyArray<string>, consented?: unknown) => ({
  tools: mcpToolsOf({
    toolSnapshot: [storedTool("create_issue", consented), storedTool("update_issue", consented)],
    allowlist,
  }),
  snapshotAt: SNAPSHOT_AT,
  updatedAt: SNAPSHOT_AT,
});

const draftOf = (initial: McpToolDraftSource) => {
  const source = $state({ current: initial });
  const draft = new McpToolDraft(() => source.current);

  return { source, draft };
};

describe("McpToolDraft", () => {
  it("tracks edits against the synced tools and builds the save payload", () => {
    const { draft } = draftOf(sourceOf(["create_issue"]));

    expect(draft.dirty).toBe(false);
    expect(draft.pending).toBe(false);

    draft.setAllowed("update_issue", true);
    draft.setAsk("create_issue", "auto");

    expect(draft.dirty).toBe(true);
    expect(draft.payload).toStrictEqual({
      allowlist: ["create_issue", "update_issue"],
      approvals: [{ tool: "create_issue", approval: "never" }],
    });

    draft.setAllowed("update_issue", false);
    draft.setAsk("create_issue", "ask");

    expect(draft.dirty).toBe(false);
  });

  it("keeps saved edits on screen until sync lands, then reads the synced row", () => {
    const { source, draft } = draftOf(sourceOf([]));

    draft.setAll(true);
    draft.markSaved();

    expect(draft.pending).toBe(false);
    expect(draft.rows.every((row) => row.allowed)).toBe(true);

    source.current = { ...sourceOf(["create_issue", "update_issue"]), updatedAt: SNAPSHOT_AT + 1 };

    expect(draft.dirty).toBe(false);
    expect(draft.rows.every((row) => row.allowed)).toBe(true);

    source.current = { ...sourceOf(["create_issue"]), updatedAt: SNAPSHOT_AT + 2 };

    expect(draft.dirty).toBe(false);
    expect(draft.rows.map((row) => row.allowed)).toStrictEqual([true, false]);
  });

  it("asks for a save while tools need review", () => {
    const { draft } = draftOf(sourceOf([], null));

    expect(draft.needsReview).toBe(true);
    expect(draft.dirty).toBe(false);
    expect(draft.pending).toBe(true);
  });

  it("flags a snapshot that changed under an edit", () => {
    const { source, draft } = draftOf(sourceOf([]));

    draft.setAllowed("create_issue", true);

    expect(draft.notice).toBeNull();

    source.current = { ...sourceOf([]), snapshotAt: SNAPSHOT_AT + 60_000 };

    expect(draft.notice).toBe("changed");

    draft.discard();

    expect(draft.notice).toBeNull();
    expect(draft.dirty).toBe(false);
  });

  it("shows a server notice until the next save", () => {
    const { draft } = draftOf(sourceOf([]));

    draft.flag("destructive");

    expect(draft.notice).toBe("destructive");

    draft.markSaved();

    expect(draft.notice).toBeNull();
  });
});
