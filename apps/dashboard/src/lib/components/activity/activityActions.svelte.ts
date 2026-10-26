import type { ActivityEntry, ActivitySnoozeChoice } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { snoozeUntil } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { Match, Option } from "effect";
import { useZeroMutation } from "$lib/components/zero";
import { browserTimeZone } from "$lib/utils/browserTimeZone";
import { untitledLabel } from "./activityReasons";

export interface ActivityLastAction {
  readonly id: string;
  readonly title: string;
  readonly kind: "deleted" | "snoozed" | "done" | "dropped" | "markedAllRead" | "deletedAllRead";
  readonly promiseId: string | null;
  readonly bulkId: string | null;
  readonly leaves: boolean;
}

const lastOf = (entry: ActivityEntry) => ({
  id: entry.id,
  title: entry.title ?? untitledLabel(entry.subjectKind),
});

class ActivityActions {
  readonly #open;
  readonly #markUnread;
  readonly #remove;
  readonly #undone;
  readonly #snooze;
  readonly #unsnooze;
  readonly #promiseDone;
  readonly #promiseDrop;
  readonly #promiseReopen;
  readonly #markAllRead;
  readonly #deleteAllRead;
  readonly #undoBulk;

  #last = $state<ActivityLastAction | null>(null);

  constructor() {
    this.#open = useZeroMutation(() => ({ mutator: mutators.activity.open }));
    this.#markUnread = useZeroMutation(() => ({
      mutator: mutators.activity.markUnread,
      errorMessage: m.activity_mark_unread_failed(),
    }));
    this.#remove = useZeroMutation(() => ({
      mutator: mutators.activity.remove,
      errorMessage: m.activity_delete_failed(),
    }));
    this.#undone = useZeroMutation(() => ({
      mutator: mutators.activity.undone,
      errorMessage: m.activity_undo_failed(),
    }));
    this.#snooze = useZeroMutation(() => ({
      mutator: mutators.activity.snooze,
      errorMessage: m.activity_snooze_failed(),
    }));
    this.#unsnooze = useZeroMutation(() => ({
      mutator: mutators.activity.unsnooze,
      errorMessage: m.activity_undo_failed(),
    }));
    this.#promiseDone = useZeroMutation(() => ({
      mutator: mutators.promise.markDone,
      errorMessage: m.dm_extras_promise_done_failed(),
    }));
    this.#promiseDrop = useZeroMutation(() => ({
      mutator: mutators.promise.drop,
      errorMessage: m.dm_extras_promise_drop_failed(),
    }));
    this.#markAllRead = useZeroMutation(() => ({
      mutator: mutators.activity.markAllRead,
      errorMessage: m.activity_mark_all_read_failed(),
    }));
    this.#deleteAllRead = useZeroMutation(() => ({
      mutator: mutators.activity.deleteAllRead,
      errorMessage: m.activity_delete_all_read_failed(),
    }));
    this.#undoBulk = useZeroMutation(() => ({
      mutator: mutators.activity.undoBulk,
      errorMessage: m.activity_undo_failed(),
    }));
    this.#promiseReopen = useZeroMutation(() => ({
      mutator: mutators.promise.reopen,
      errorMessage: m.dm_extras_promise_reopen_failed(),
    }));
  }

  get last() {
    return this.#last;
  }

  open(entry: ActivityEntry) {
    if (entry.unread && !entry.deleted) void this.#open.mutate({ id: entry.id });
  }

  markUnread(entry: ActivityEntry) {
    if (!entry.deleted) void this.#markUnread.mutate({ id: entry.id });
  }

  remove(entry: ActivityEntry) {
    if (entry.deleted) return;

    void this.#remove.mutate({ id: entry.id });
    this.#last = { ...lastOf(entry), kind: "deleted", promiseId: null, bulkId: null, leaves: true };
  }

  promiseDone(entry: ActivityEntry) {
    void this.#promiseDone.mutate({ id: entry.subjectId, via: "activity" });
    this.#last = {
      ...lastOf(entry),
      kind: "done",
      promiseId: entry.subjectId,
      bulkId: null,
      leaves: false,
    };
  }

  promiseDrop(entry: ActivityEntry) {
    void this.#promiseDrop.mutate({ id: entry.subjectId });
    this.#last = {
      ...lastOf(entry),
      kind: "dropped",
      promiseId: entry.subjectId,
      bulkId: null,
      leaves: false,
    };
  }

  markAllRead() {
    this.#bulk("markedAllRead", (id) => void this.#markAllRead.mutate({ id }));
  }

  deleteAllRead() {
    this.#bulk("deletedAllRead", (id) => void this.#deleteAllRead.mutate({ id }));
  }

  #bulk(kind: "markedAllRead" | "deletedAllRead", run: (id: string) => void) {
    const id = createId();

    run(id);
    this.#last = { id, title: "", kind, promiseId: null, bulkId: id, leaves: false };
  }

  snooze(entry: ActivityEntry, choice: ActivitySnoozeChoice) {
    if (entry.deleted) return;

    const args = Match.value(choice).pipe(
      Match.discriminatorsExhaustive("source")({
        preset: ({ preset }) => ({
          id: entry.id,
          preset,
          until: Option.getOrNull(
            snoozeUntil({ preset, now: Date.now(), timeZone: browserTimeZone() ?? null }),
          ),
        }),
        typed: ({ until }) => ({ id: entry.id, preset: null, until }),
      }),
    );

    void this.#snooze.mutate(args);
    this.#last = { ...lastOf(entry), kind: "snoozed", promiseId: null, bulkId: null, leaves: true };
  }

  undo() {
    const last = this.#last;

    if (last === null) return null;

    this.#last = null;

    Match.value(last.kind).pipe(
      Match.whenOr(
        "markedAllRead",
        "deletedAllRead",
        () => void this.#undoBulk.mutate({ id: last.id }),
      ),
      Match.when("deleted", () => void this.#undone.mutate({ id: last.id })),
      Match.when("snoozed", () => void this.#unsnooze.mutate({ id: last.id })),
      Match.orElse(() => {
        if (last.promiseId !== null) void this.#promiseReopen.mutate({ id: last.promiseId });
      }),
    );

    return last;
  }
}

export const useActivityActions = () => new ActivityActions();
