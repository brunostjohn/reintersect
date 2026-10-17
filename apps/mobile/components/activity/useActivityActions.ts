import type { ActivityEntry, ActivityLastActionKind, ActivitySnoozeChoice } from "./types";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { mutators } from "@reintersect/zero";
import { getCalendars } from "expo-localization";
import { useMemo } from "react";
import { runReportedMutation } from "@/components/circlesAll/reportedMutation";
import { useMyMemberId } from "@/lib/member";
import { runMutation } from "@/lib/runMutation";
import { untitledLabel } from "./activityReasons";
import { snoozeArgs } from "./activitySnooze";
import { rememberActivityAction, takeActivityAction } from "./activityUndo";

interface RememberOptions {
  readonly entry: ActivityEntry;
  readonly kind: ActivityLastActionKind;
  readonly promiseId: string | null;
}

export const useActivityActions = () => {
  const zero = useZero();
  const memberId = useMyMemberId();

  return useMemo(() => {
    const remember = ({ entry, kind, promiseId }: RememberOptions) =>
      rememberActivityAction({
        id: entry.id,
        title: entry.title ?? untitledLabel(entry.subjectKind),
        kind,
        promiseId,
        memberId,
        at: Date.now(),
      });

    const done = (entry: ActivityEntry) => {
      runReportedMutation(
        () => zero.mutate(mutators.activity.done({ id: entry.id, via: "button" })),
        m.activity_done_failed(),
      );
      remember({ entry, kind: "done", promiseId: null });
    };

    const promiseDone = (entry: ActivityEntry) => {
      runReportedMutation(
        () => zero.mutate(mutators.promise.markDone({ id: entry.subjectId, via: "activity" })),
        m.dm_extras_promise_done_failed(),
      );
      remember({ entry, kind: "done", promiseId: entry.subjectId });
    };

    const promiseDrop = (entry: ActivityEntry) => {
      runReportedMutation(
        () => zero.mutate(mutators.promise.drop({ id: entry.subjectId })),
        m.dm_extras_promise_drop_failed(),
      );
      remember({ entry, kind: "dropped", promiseId: entry.subjectId });
    };

    const snooze = (entry: ActivityEntry, choice: ActivitySnoozeChoice) => {
      const args = snoozeArgs({
        id: entry.id,
        choice,
        now: Date.now(),
        timeZone: getCalendars()[0]?.timeZone ?? null,
      });

      runReportedMutation(
        () => zero.mutate(mutators.activity.snooze(args)),
        m.activity_snooze_failed(),
      );
      remember({ entry, kind: "snoozed", promiseId: null });
    };

    const seen = (id: string) =>
      runMutation(zero.mutate(mutators.activity.markSeen({ id })), { silent: true });

    const undo = () => {
      const last = takeActivityAction();

      if (last === null) return;

      const { promiseId } = last;

      if (promiseId !== null) {
        runReportedMutation(
          () => zero.mutate(mutators.promise.reopen({ id: promiseId })),
          m.dm_extras_promise_reopen_failed(),
        );
      }
      if (last.kind === "snoozed") {
        runReportedMutation(
          () => zero.mutate(mutators.activity.unsnooze({ id: last.id })),
          m.activity_undo_failed(),
        );
        return;
      }
      runReportedMutation(
        () => zero.mutate(mutators.activity.undone({ id: last.id })),
        m.activity_undo_failed(),
      );
    };

    return { done, promiseDone, promiseDrop, snooze, seen, undo };
  }, [zero, memberId]);
};

export type ActivityActions = ReturnType<typeof useActivityActions>;
