import type { ActivityEntry, ActivitySnoozeChoice } from "./types";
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
  readonly kind: "deleted" | "snoozed" | "done" | "dropped";
  readonly promiseId: string | null;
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
    if (!entry.deleted) void this.#remove.mutate({ id: entry.id });
    this.#last = { ...lastOf(entry), kind: "deleted", promiseId: null, leaves: true };
  }

  promiseDone(entry: ActivityEntry) {
    void this.#promiseDone.mutate({ id: entry.subjectId, via: "activity" });
    this.#last = { ...lastOf(entry), kind: "done", promiseId: entry.subjectId, leaves: false };
  }

  promiseDrop(entry: ActivityEntry) {
    void this.#promiseDrop.mutate({ id: entry.subjectId });
    this.#last = { ...lastOf(entry), kind: "dropped", promiseId: entry.subjectId, leaves: false };
  }

  snooze(entry: ActivityEntry, choice: ActivitySnoozeChoice) {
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

    if (!entry.deleted) void this.#snooze.mutate(args);
    this.#last = { ...lastOf(entry), kind: "snoozed", promiseId: null, leaves: true };
  }

  undo() {
    const last = this.#last;

    if (last === null) return null;

    this.#last = null;

    Match.value(last.kind).pipe(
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
