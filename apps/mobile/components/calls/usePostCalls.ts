import type { CallMirror } from "@/components/calls/callMirror";
import type { CallRecord, CallRsvpResponse } from "@/components/calls/types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { CALL_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array, Duration, Option, Order, pipe } from "effect";
import { Alert } from "react-native";
import { CAN_PROMPT_RENAME } from "@/components/agents/agentConversationActions";
import { isInJoinWindow } from "@/components/calls/callCardState";
import { copyCallLink, guestCallUrl } from "@/components/calls/callLinks";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { useNow } from "@/components/calls/useNow";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

const NOW_TICK_MS = Duration.toMillis(Duration.seconds(15));

const BY_START = Order.mapInput(Order.number, (call: CallRecord) => call.scheduledFor ?? 0);

export interface PostCallsInputs {
  postId: string;
  teamId: string;
  teamSlug: string;
}

export type CallLinkSource = "menu" | "card";

export const usePostCalls = ({ postId, teamId, teamSlug }: PostCallsInputs) => {
  const z = useZero();
  const enabled = useCallsEnabled();
  const nowMs = useNow(NOW_TICK_MS);
  const memberId = useMyMemberId();
  const [membership] = useQuery(
    enabled && teamSlug !== "" && queries.circles.meMember({ teamSlug }),
  );
  const [rows, details] = useQuery(enabled && queries.calls.forPost({ postId, teamId }));
  const [mirrorRows, mirrorDetails] = useQuery(
    enabled && queries.calls.mirrorsForPost({ postId, teamId }),
  );

  const calls: readonly CallRecord[] = rows ?? [];
  const mirrors: readonly CallMirror[] = mirrorRows ?? [];
  const liveCall = calls.find(({ status }) => status === "live");
  const liveMirror = mirrors.find(({ status }) => status === "live");
  const pendingInstant = calls.find(
    ({ status, scheduledFor }) => status === "scheduled" && scheduledFor === null,
  );
  const nextScheduled = pipe(
    calls,
    Array.filter(({ status, scheduledFor }) => status === "scheduled" && scheduledFor !== null),
    Array.sort(BY_START),
    Array.head,
    Option.getOrUndefined,
  );
  const joinableScheduled =
    nextScheduled !== undefined && isInJoinWindow(nextScheduled.scheduledFor, nowMs)
      ? nextScheduled
      : undefined;
  const elevated = membership?.role === "owner" || membership?.role === "admin";
  const manages = (call: CallRecord) => call.createdById === memberId || elevated;

  const startInstant = async () => {
    const ongoing = liveCall ?? liveMirror ?? pendingInstant;

    if (ongoing !== undefined) return ongoing.id;

    const callId = createId();
    const { server } = z.mutate(
      mutators.calls.create({
        callId,
        postId,
        teamId,
        mode: "instant",
        scheduledFor: null,
        invitees: [],
        inviteEmails: [],
      }),
    );
    const result = await server;

    if (result.type === "error") {
      showToast({ kind: "error", title: m.calls_start_failed() });
      return undefined;
    }

    return callId;
  };

  const rename = (call: CallRecord, shownTitle: string) =>
    Alert.prompt(
      m.calls_recap_rename_title({ noun: "meeting" }),
      [m.calls_recap_rename_description({ noun: "meeting" }), m.calls_recap_rename_hint()].join(
        " ",
      ),
      [
        { text: m.common_actions_cancel(), style: "cancel" },
        {
          text: m.common_actions_save(),
          isPreferred: true,
          onPress: (value?: string) => {
            const title = (value ?? "").trim().slice(0, CALL_TITLE_MAX_LENGTH).trim();
            if (title === shownTitle.trim() || title === (call.title ?? "").trim()) return;
            runMutation(z.mutate(mutators.calls.rename({ callId: call.id, title })));
            haptics.success();
          },
        },
      ],
      "plain-text",
      shownTitle,
    );

  const copyLink = async (call: CallRecord, source: CallLinkSource) => {
    const copied = await copyCallLink(guestCallUrl(call.shareToken));

    if (copied)
      captureMobileEvent("call_link_copied", { call_id: call.id, post_id: postId, source });
  };

  return {
    enabled,
    ready: details.type === "complete" && mirrorDetails.type === "complete",
    calls,
    mirrors,
    nowMs,
    memberId,
    liveCall,
    live: liveCall !== undefined || liveMirror !== undefined,
    nextScheduled,
    joinableScheduled,
    joinTarget: liveCall ?? liveMirror ?? joinableScheduled,
    primary: liveCall ?? joinableScheduled ?? nextScheduled,
    canCancel: (call: CallRecord) => call.status === "scheduled" && manages(call),
    canEnd: (call: CallRecord) => call.status === "live" && manages(call),
    canInvite: (call: CallRecord) => call.status === "scheduled" || call.status === "live",
    canRename: (call: CallRecord) =>
      CAN_PROMPT_RENAME && call.status !== "cancelled" && manages(call),
    canMove: (call: CallRecord) =>
      call.status === "scheduled" &&
      call.scheduledFor !== null &&
      call.startedAt === null &&
      manages(call),
    startInstant,
    rename,
    copyLink,
    cancel: (callId: string) => runMutation(z.mutate(mutators.calls.cancel({ callId }))),
    rsvp: (callId: string, response: CallRsvpResponse) => {
      haptics.select();
      runMutation(z.mutate(mutators.calls.rsvp({ callId, response })));
    },
  };
};

export type PostCalls = ReturnType<typeof usePostCalls>;
