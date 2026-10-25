import type { useRouter } from "expo-router";
import type { CallMenuActions, CallRecord, VisibleCallCardState } from "@/components/calls/types";
import type { PostCalls, PostCallsInputs } from "@/components/calls/usePostCalls";
import { m } from "@reintersect/copy/messages";
import { isLiveState, isUpcomingState } from "@/components/calls/CallCardRow";
import { endCallForEveryone } from "@/components/calls/callApi";
import { confirmDestructive } from "@/lib/confirm";

export interface CallCardEntry {
  call: CallRecord;
  state: VisibleCallCardState;
}

export interface CardMenuOptions {
  calls: PostCalls;
  entry: CallCardEntry;
  title: string;
  location: PostCallsInputs;
  router: ReturnType<typeof useRouter>;
}

export const cardMenu = ({
  calls,
  entry,
  title,
  location,
  router,
}: CardMenuOptions): CallMenuActions => {
  const { call, state } = entry;
  const upcoming = isUpcomingState(state);
  const live = isLiveState(state);
  const callParams = { callId: call.id, postId: location.postId, teamSlug: location.teamSlug };

  return {
    onViewTranscript:
      state === "ended_summary"
        ? () =>
            router.push({
              pathname: "/call/[callId]/summary",
              params: { callId: call.id, pane: "transcript", source: "card" },
            })
        : undefined,
    onInvite:
      (upcoming || live) && calls.canInvite(call)
        ? () => router.push({ pathname: "/call/[callId]/invite", params: callParams })
        : undefined,
    onRename: calls.canRename(call) ? () => calls.rename(call, title) : undefined,
    onMove:
      upcoming && calls.canMove(call)
        ? () =>
            router.push({
              pathname: "/call/schedule",
              params: { ...callParams, teamId: location.teamId },
            })
        : undefined,
    onCopyLink: upcoming || live ? () => void calls.copyLink(call, "card") : undefined,
    onEnd:
      live && calls.canEnd(call)
        ? () =>
            confirmDestructive({
              title: m.calls_stage_end_dialog_title({ noun: "meeting" }),
              message: m.calls_stage_end_dialog_description(),
              confirmLabel: m.calls_stage_end_for_everyone(),
              onConfirm: () => void endCallForEveryone(call.id),
            })
        : undefined,
    onCancel:
      upcoming && calls.canCancel(call)
        ? () =>
            confirmDestructive({
              title: m.mobile_calls_cancel_confirm_title(),
              confirmLabel: m.calls_recap_menu_cancel_call({ noun: "meeting" }),
              cancelLabel: m.common_actions_not_now(),
              onConfirm: () => calls.cancel(call.id),
            })
        : undefined,
  };
};

export const readOnlyMenu = ({
  onViewTranscript,
  onEnd,
  onCancel,
}: CallMenuActions): CallMenuActions => ({
  onCancel,
  onEnd,
  onViewTranscript,
});
