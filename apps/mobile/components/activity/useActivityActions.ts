import type { ActivityEntry, ActivityLastActionKind, ActivitySnoozeChoice } from "./types";
import { createId } from "@paralleldrive/cuid2";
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
        bulkId: null,
        memberId,
        at: Date.now(),
      });

    const bulk = (kind: "markedAllRead" | "deletedAllRead") => {
      const id = createId();
      const mutate =
        kind === "markedAllRead"
          ? () => zero.mutate(mutators.activity.markAllRead({ id }))
          : () => zero.mutate(mutators.activity.deleteAllRead({ id }));

      runReportedMutation(
        mutate,
        kind === "markedAllRead"
          ? m.activity_mark_all_read_failed()
          : m.activity_delete_all_read_failed(),
      );
      rememberActivityAction({
        id,
        title: "",
        kind,
        promiseId: null,
        bulkId: id,
        memberId,
        at: Date.now(),
      });
    };

    const markAllRead = () => bulk("markedAllRead");

    const deleteAllRead = () => bulk("deletedAllRead");

    const open = (entry: Pick<ActivityEntry, "id" | "unread" | "deleted">) => {
      if (!entry.unread || entry.deleted) return;

      runMutation(zero.mutate(mutators.activity.open({ id: entry.id })), { silent: true });
    };

    const markUnread = (entry: ActivityEntry) => {
      if (entry.unread || entry.deleted) return;

      runReportedMutation(
        () => zero.mutate(mutators.activity.markUnread({ id: entry.id })),
        m.activity_mark_unread_failed(),
      );
    };

    const remove = (entry: ActivityEntry) => {
      if (entry.deleted) return;

      runReportedMutation(
        () => zero.mutate(mutators.activity.remove({ id: entry.id })),
        m.activity_delete_failed(),
      );
      remember({ entry, kind: "deleted", promiseId: null });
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
      if (entry.deleted) return;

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

    const undo = () => {
      const last = takeActivityAction();

      if (last === null) return;

      const { promiseId, bulkId } = last;

      if (bulkId !== null) {
        runReportedMutation(
          () => zero.mutate(mutators.activity.undoBulk({ id: bulkId })),
          m.activity_undo_failed(),
        );
        return;
      }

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
      }
      if (last.kind === "deleted") {
        runReportedMutation(
          () => zero.mutate(mutators.activity.undone({ id: last.id })),
          m.activity_undo_failed(),
        );
      }
    };

    return {
      open,
      markUnread,
      remove,
      markAllRead,
      deleteAllRead,
      promiseDone,
      promiseDrop,
      snooze,
      undo,
    };
  }, [zero, memberId]);
};

export type ActivityActions = ReturnType<typeof useActivityActions>;
