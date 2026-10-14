import type { ActivityDoneVia } from "@reintersect/effect/schema";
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
  readonly state: ActivityEntry["state"];
  readonly kind: "done" | "snoozed" | "dropped";
  readonly promiseId: string | null;
}

const lastOf = (entry: ActivityEntry) => ({
  id: entry.id,
  state: entry.state,
  title: entry.title ?? untitledLabel(entry.subjectKind),
});

class ActivityActions {
  readonly #done;
  readonly #undone;
  readonly #snooze;
  readonly #unsnooze;
  readonly #seen;
  readonly #promiseDone;
  readonly #promiseDrop;
  readonly #promiseReopen;

  #last = $state<ActivityLastAction | null>(null);

  constructor() {
    this.#done = useZeroMutation(() => ({
      mutator: mutators.activity.done,
      errorMessage: m.activity_done_failed(),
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
    this.#seen = useZeroMutation(() => ({ mutator: mutators.activity.markSeen }));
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

  done(entry: ActivityEntry, via: ActivityDoneVia) {
    if (entry.state !== "done") void this.#done.mutate({ id: entry.id, via });
    this.#last = { ...lastOf(entry), kind: "done", promiseId: null };
  }

  promiseDone(entry: ActivityEntry) {
    void this.#promiseDone.mutate({ id: entry.subjectId, via: "activity" });
    this.#last = { ...lastOf(entry), kind: "done", promiseId: entry.subjectId };
  }

  promiseDrop(entry: ActivityEntry) {
    void this.#promiseDrop.mutate({ id: entry.subjectId });
    this.#last = { ...lastOf(entry), kind: "dropped", promiseId: entry.subjectId };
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

    if (entry.state !== "done") void this.#snooze.mutate(args);
    this.#last = { ...lastOf(entry), kind: "snoozed", promiseId: null };
  }

  undo() {
    const last = this.#last;

    if (last === null) return null;

    this.#last = null;

    if (last.promiseId === null && last.state === "done") return last.id;

    if (last.promiseId !== null) void this.#promiseReopen.mutate({ id: last.promiseId });
    if (last.kind === "snoozed") void this.#unsnooze.mutate({ id: last.id });
    else void this.#undone.mutate({ id: last.id });

    return last.id;
  }

  seen(id: string) {
    void this.#seen.mutate({ id });
  }
}

export const useActivityActions = () => new ActivityActions();
