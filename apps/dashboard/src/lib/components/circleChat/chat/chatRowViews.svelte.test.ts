import type { ChatMessageRow, ChatRow } from "$lib/components/circleChat/types";
import { flushSync } from "svelte";
import { describe, expect, it, vi } from "vitest";
import { ChatRowViews } from "./chatRowViews.svelte";

interface Entry {
  readonly id: string;
}

const baseRow = (entry: Entry) => ({ kind: "message", messageId: entry.id }) as ChatMessageRow;

describe("ChatRowViews", () => {
  it("re-decorates a row when its decoration changes without rebuilding the row", () => {
    const label = $state({ title: "Launch video" });
    const entries = [{ id: "m-1" }, { id: "m-2" }];
    const toRow = vi.fn((entry: Entry): ChatRow | null => baseRow(entry));
    const decorate = vi.fn((row: ChatRow | null, entry: Entry) =>
      entry.id === "m-1" && row?.kind === "message"
        ? ({ ...row, conversation: { title: label.title } } as ChatMessageRow)
        : row,
    );
    const seen: Array<ChatRow | null> = [];

    const cleanup = $effect.root(() => {
      const views = new ChatRowViews({
        entries: () => entries,
        context: () => ({}),
        toRow,
        decorate,
      });

      $effect(() => {
        seen.push(views.rowOf(entries[0] as Entry));
      });
    });
    flushSync();

    label.title = "Launch video, final cut";
    flushSync();

    expect(toRow).toHaveBeenCalledTimes(1);
    expect(decorate).toHaveBeenCalledTimes(2);
    expect(seen.map((row) => (row?.kind === "message" ? row.conversation?.title : null))).toEqual([
      "Launch video",
      "Launch video, final cut",
    ]);
    cleanup();
  });

  it("builds a row on demand for an entry outside the loaded run, decorated the same way", () => {
    const toRow = vi.fn((entry: Entry): ChatRow | null => baseRow(entry));
    const decorate = (row: ChatRow | null) => (row?.kind === "message" ? null : row);

    const cleanup = $effect.root(() => {
      const views = new ChatRowViews({ entries: () => [], context: () => ({}), toRow, decorate });

      expect(views.rowOf({ id: "m-9" })).toBeNull();
    });

    cleanup();
  });
});
