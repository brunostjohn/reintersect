import type { ActivityItemRow } from "@reintersect/zero";
import type { ZeroVirtualListController } from "$lib/components/zero";
import type { useActivityActions } from "./activityActions.svelte";
import type { useActivitySelection } from "./activitySelection.svelte";
import type { ActivityVisit } from "./activityVisit.svelte";
import type { ActivityEntry } from "./types";
import { m } from "@reintersect/copy/messages";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

interface ActivityUndoSources {
  readonly visit: ActivityVisit<ActivityItemRow>;
  readonly actions: ReturnType<typeof useActivityActions>;
  readonly selection: ReturnType<typeof useActivitySelection>;
  readonly rows: () => readonly ActivityItemRow[];
  readonly controller: () => ZeroVirtualListController<ActivityItemRow> | undefined;
}

interface BulkRemoved {
  readonly ids: readonly string[];
  readonly kept: ReadonlyMap<string, number>;
}

const NOTHING_REMOVED: BulkRemoved = { ids: [], kept: new Map() };

class ActivityUndo {
  readonly #sources: ActivityUndoSources;
  readonly #bulkQuery;

  #bulkRemoved = $state.raw<BulkRemoved>(NOTHING_REMOVED);
  #quietUndo = $state<string | null>(null);

  readonly #lastTitle = $derived.by(() => {
    const { last } = this.#sources.actions;
    const bulk = this.#bulkQuery.current;

    if (last === null || last.bulkId === null) return last?.title ?? "";
    if (bulk === undefined || bulk.id !== last.bulkId) return "";

    return bulk.skipped > 0
      ? m.activity_bulk_count_kept({ count: bulk.affected, kept: bulk.skipped })
      : m.activity_bulk_count({ count: bulk.affected });
  });

  constructor(sources: ActivityUndoSources) {
    this.#sources = sources;
    this.#bulkQuery = useZeroQuery(() => {
      const bulkId = sources.actions.last?.bulkId ?? null;

      return bulkId === null ? undefined : queries.activity.bulkAction({ id: bulkId });
    });
  }

  get lastTitle() {
    return this.#lastTitle;
  }

  dropRow(entry: ActivityEntry) {
    if (entry.id === this.#sources.selection.selectedId) {
      this.#quietUndo = null;
      this.#sources.selection.leave(entry);
      return;
    }

    this.#sources.selection.keepFocusAfterRemoving(entry);
    this.#sources.visit.dismiss(entry.id);
    this.#sources.controller()?.remove([entry.id]);
    this.#quietUndo = entry.id;
  }

  deleteAllRead() {
    const { visit, actions, selection } = this.#sources;
    const removed = this.#sources
      .rows()
      .filter((row) => !(row.unread || row.hasOpenRequest))
      .map(({ id }) => id);

    actions.deleteAllRead();
    this.#bulkRemoved = { ids: removed, kept: visit.dismissAll(removed) };
    this.#sources.controller()?.remove(removed);
    if (selection.selectedId !== null && removed.includes(selection.selectedId)) {
      selection.clearAfterBulk();
    }
  }

  undo() {
    const { visit, actions, selection } = this.#sources;
    const controller = this.#sources.controller();
    const last = actions.undo();

    if (last?.kind === "deletedAllRead") {
      visit.restoreAll(this.#bulkRemoved.kept);
      for (const id of this.#bulkRemoved.ids) controller?.refresh(id, { allowInsert: true });
      this.#bulkRemoved = NOTHING_REMOVED;
    }
    if (last === null || !last.leaves) return;

    visit.restore(last.id);
    controller?.refresh(last.id, { allowInsert: true });
    if (last.id === this.#quietUndo) {
      this.#quietUndo = null;
      return;
    }

    selection.reselect(last.id);
  }
}

export const useActivityUndo = (sources: ActivityUndoSources) => new ActivityUndo(sources);
