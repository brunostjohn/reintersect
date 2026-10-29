import type { ActivityItemRow } from "@reintersect/zero";
import type { ZeroVirtualListController } from "$lib/components/zero";
import type { InputModality } from "$lib/composerAutofocus";
import type { useActivityActions } from "./activityActions.svelte";
import type { ActivityVisit } from "./activityVisit.svelte";
import type { ActivityEntry, ActivityFilter, ActivityMode } from "./types";
import { queries } from "@reintersect/zero";
import { watch } from "runed";
import { untrack } from "svelte";
import { goto } from "$app/navigation";
import { page } from "$app/state";
import { analytics } from "$lib/analytics";
import { useZeroQuery } from "$lib/components/zero";
import { activationModality } from "$lib/composerAutofocus";
import { activityEntryOf } from "./activityEntry";
import { activityPageHref, showsLiveSource } from "./activityHref";
import { readActivityLocation, useActivityLocation } from "./activityLocation.svelte";
import { useActivityPromise } from "./activityPromise.svelte";

const LIVE_DELAY_MS = 250;

interface ActivityListHandle {
  focusRow: (id: string) => Promise<unknown>;
}

interface ActivitySelectionSources {
  readonly visit: ActivityVisit<ActivityItemRow>;
  readonly actions: ReturnType<typeof useActivityActions>;
  readonly rows: () => readonly ActivityItemRow[];
  readonly wide: () => boolean;
  readonly controller: () => ZeroVirtualListController<ActivityItemRow> | undefined;
  readonly list: () => ActivityListHandle | undefined;
}

interface LandOptions {
  readonly id: string | null;
  readonly push?: boolean;
  readonly entry?: ActivityEntry;
}

class ActivitySelection {
  readonly #sources: ActivitySelectionSources;
  readonly #location = useActivityLocation();
  readonly #initial = untrack(() => readActivityLocation(page.url));
  readonly #linkFocus = { id: this.#initial.item, focus: this.#initial.focus };
  readonly #opening = { id: null as string | null };

  #filter = $state<ActivityFilter>(this.#initial.filter);
  #chosenId = $state<string | null>(this.#initial.item);
  #subjectKey = $state<string | null>(this.#initial.subject);
  #mode = $state<ActivityMode>("live");
  #pushed = $state(this.#initial.item !== null || this.#initial.subject !== null);
  #entryModality = $state<InputModality>(
    this.#initial.item === null && this.#initial.subject === null ? "keyboard" : "pointer",
  );
  #focusRequest = $state(0);
  #staleRows = $state.raw<readonly ActivityItemRow[] | null>(null);
  #autoSelectHeld = $state(false);
  #autoChosenId = $state<string | null>(null);

  readonly #listFresh;
  readonly #autoSelectedId;
  readonly #selectedId;
  readonly #subjectQuery;
  readonly #selectedQuery;
  readonly #selected;
  readonly #selectedMissing;
  readonly #promise;
  readonly #showDetail;
  readonly #detailMode;
  readonly #displayed;
  readonly #neighbours;

  constructor(sources: ActivitySelectionSources) {
    this.#sources = sources;
    this.#listFresh = $derived(
      this.#staleRows === null || sources.controller()?.loadedRows !== this.#staleRows,
    );
    this.#autoSelectedId = $derived(
      sources.wide() && this.#subjectKey === null && this.#listFresh && !this.#autoSelectHeld
        ? (sources.rows()[0]?.id ?? null)
        : null,
    );
    this.#selectedId = $derived(this.#chosenId ?? this.#autoSelectedId);
    this.#subjectQuery = useZeroQuery(() =>
      this.#subjectKey === null
        ? undefined
        : queries.activity.rowBySubject({ subjectKey: this.#subjectKey }),
    );
    this.#selectedQuery = useZeroQuery(() =>
      this.#selectedId === null ? undefined : queries.activity.row({ id: this.#selectedId }),
    );
    this.#selected = $derived(
      this.#selectedQuery.current?.id === this.#selectedId &&
        this.#selectedQuery.current !== undefined
        ? activityEntryOf(this.#selectedQuery.current)
        : undefined,
    );
    this.#selectedMissing = $derived(
      this.#selectedId !== null &&
        this.#selectedQuery.complete &&
        this.#selectedQuery.current === undefined,
    );
    this.#promise = useActivityPromise(() => this.#selected);
    this.#showDetail = $derived(sources.wide() || this.#pushed);
    this.#detailMode = $derived(
      this.#location.landed(this.#selectedId) ? this.#mode : ("preview" as const),
    );
    this.#displayed = $derived(this.#showDetail && this.#detailMode === "live");
    this.#neighbours = $derived.by(() => {
      if (!this.#displayed || this.#entryModality !== "keyboard") return [];

      const rows = sources.rows();
      const index = rows.findIndex((row) => row.id === this.#selectedId);

      return index === -1
        ? []
        : [rows[index + 1], rows[index - 1]].flatMap((row) => (row ? [activityEntryOf(row)] : []));
    });

    if (this.#initial.from !== null) {
      analytics.capture("activity_opened", { from: this.#initial.from });
      this.#location.forgetSource();
    }

    watch(
      () => [this.#subjectQuery.current, this.#subjectQuery.complete] as const,
      ([row, complete]) => {
        if (this.#subjectKey === null) return;
        if (row === undefined) {
          if (complete) this.#subjectKey = null;
          return;
        }

        this.#chosenId = row.id;
        this.#subjectKey = null;
        this.#linkFocus.id = row.id;
        this.#land({ id: row.id, entry: activityEntryOf(row) });
      },
    );

    watch(
      () => this.#autoSelectedId,
      (id) => {
        if (this.#chosenId === null && id !== null) {
          this.#chosenId = id;
          this.#autoChosenId = id;
          this.#land({ id });
        }
      },
    );

    watch(
      () => this.#location.pushedItem,
      (item) => {
        if (item === undefined) this.#pushed = false;
      },
      { lazy: true },
    );

    $effect(() => {
      const row = this.#selectedQuery.current;

      if (row?.id === this.#selectedId && this.#filter === "unread") {
        untrack(() => sources.visit.remember(row));
      }
    });

    $effect(() => {
      if (this.#mode !== "preview" || this.#selectedId === null) return;

      const timer = setTimeout(() => (this.#mode = "live"), LIVE_DELAY_MS);

      return () => clearTimeout(timer);
    });

    $effect(() => {
      const entry = this.#selected;
      const opens =
        this.#displayed &&
        entry !== undefined &&
        (entry.id !== this.#autoChosenId || showsLiveSource(entry));

      if (!opens) this.#opening.id = null;
      if (!(entry && opens) || this.#opening.id === entry.id) return;

      this.#opening.id = entry.id;
      untrack(() => sources.actions.open(entry));
    });
  }

  get filter() {
    return this.#filter;
  }

  get selectedId() {
    return this.#selectedId;
  }

  get selected() {
    return this.#selected;
  }

  get selectedMissing() {
    return this.#selectedMissing;
  }

  get promise() {
    return this.#promise;
  }

  get showDetail() {
    return this.#showDetail;
  }

  get detailMode() {
    return this.#detailMode;
  }

  get displayed() {
    return this.#displayed;
  }

  get autoSelectHeld() {
    return this.#autoSelectHeld;
  }

  get pushed() {
    return this.#pushed;
  }

  get entryModality() {
    return this.#entryModality;
  }

  get focusRequest() {
    return this.#focusRequest;
  }

  get neighbours() {
    return this.#neighbours;
  }

  #entryOf(id: string | null) {
    const row = this.#sources.rows().find((candidate) => candidate.id === id);

    if (row) return activityEntryOf(row);

    return this.#selected?.id === id ? this.#selected : undefined;
  }

  #land({ id, push = false, entry = this.#entryOf(id) }: LandOptions) {
    const focus = id !== null && id === this.#linkFocus.id ? this.#linkFocus.focus : null;

    if (focus === null) this.#linkFocus.id = null;
    this.#location.land({ filter: this.#filter, item: id, entry, push, focus });
  }

  #refocusIfLost(id: string) {
    requestAnimationFrame(() => {
      if (document.activeElement !== null && document.activeElement !== document.body) return;

      void this.#sources.list()?.focusRow(id);
    });
  }

  keepFocusAfterRemoving(entry: ActivityEntry) {
    const rows = this.#sources.rows();
    const index = rows.findIndex((row) => row.id === entry.id);
    const next = rows[index + 1] ?? rows[index - 1];

    if (next) this.#refocusIfLost(next.id);
  }

  #indexOfSelected() {
    return this.#sources.rows().findIndex((row) => row.id === this.#selectedId);
  }

  focusSelected() {
    if (this.#selectedId !== null) void this.#sources.list()?.focusRow(this.#selectedId);
  }

  showFilter(next: ActivityFilter) {
    if (next === this.#filter) return;

    this.#filter = next;
    this.#sources.visit.forget();
    this.#staleRows = this.#sources.controller()?.loadedRows ?? null;
    this.#autoSelectHeld = false;
    this.#chosenId = null;
    this.#mode = "live";
    this.#land({ id: null });
  }

  pick(entry: ActivityEntry, event: MouseEvent) {
    const pageHref = activityPageHref(entry);

    if (pageHref !== null) {
      void goto(pageHref);
      return;
    }

    const modality = activationModality(event);
    const again = entry.id === this.#selectedId && this.#mode === "live" && this.#showDetail;

    this.#chosenId = entry.id;
    this.#autoChosenId = null;
    this.#mode = "live";
    this.#entryModality = modality;
    if (again && modality === "pointer") this.#focusRequest += 1;
    if (again) return;
    if (this.#sources.wide()) {
      this.#land({ id: entry.id, entry });
      return;
    }

    this.#pushed = true;
    this.#land({ id: entry.id, entry, push: true });
  }

  move(step: number) {
    const rows = this.#sources.rows();
    const index = this.#indexOfSelected();
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + step))];

    if (!next || next.id === this.#selectedId) return;

    this.#chosenId = next.id;
    this.#autoChosenId = null;
    this.#mode = "preview";
    this.#entryModality = "keyboard";
    this.#land({ id: next.id });
    void this.#sources.list()?.focusRow(next.id);
  }

  commit() {
    if (this.#selectedId === null) return;

    const target = this.#entryOf(this.#selectedId);
    const pageHref = target === undefined ? null : activityPageHref(target);

    if (pageHref !== null) {
      void goto(pageHref);
      return;
    }

    this.#chosenId = this.#selectedId;
    this.#autoChosenId = null;
    this.#mode = "live";
    this.#entryModality = "keyboard";
    if (this.#sources.wide()) return;

    this.#pushed = true;
    this.#land({ id: this.#selectedId, push: true });
  }

  leave(entry: ActivityEntry) {
    const rows = this.#sources.rows();
    const index = this.#indexOfSelected();
    const next = rows[index + 1] ?? rows[index - 1];

    this.#sources.visit.dismiss(entry.id);
    this.#sources.controller()?.remove([entry.id]);
    this.#chosenId = next?.id ?? null;
    this.#mode = "preview";
    if (this.#location.pushedItem !== undefined) history.back();
    else this.#land({ id: this.#chosenId });
    this.#pushed = false;
    if (!next) return;
    if (this.#entryModality === "keyboard") void this.#sources.list()?.focusRow(next.id);
    else this.#refocusIfLost(next.id);
  }

  back() {
    if (this.#location.pushedItem !== undefined) history.back();
    else this.#land({ id: null });
    this.#pushed = false;
    this.focusSelected();
  }

  reselect(id: string) {
    this.#chosenId = id;
    this.#autoChosenId = null;
    this.#land({ id });
  }

  clearAfterBulk() {
    this.#autoSelectHeld = true;
    this.#chosenId = null;
    this.#land({ id: null });
  }
}

export const useActivitySelection = (sources: ActivitySelectionSources) =>
  new ActivitySelection(sources);
