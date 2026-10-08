import type { CallNotJoinableReason } from "@reintersect/effect/errors";
import type { CallDisconnectReason, CallJoinOutcome } from "@/components/calls/stage/types";
import { m } from "@reintersect/copy/messages";
import { Alert } from "react-native";
import { haptics } from "@/lib/haptics";
import { showToast } from "@/lib/toast";

const NOT_JOINABLE: Record<CallNotJoinableReason, string> = {
  tooEarly: m.calls_not_joinable_too_early(),
  ended: m.calls_not_joinable_ended(),
  cancelled: m.calls_not_joinable_cancelled(),
  lobby: m.calls_not_joinable_lobby(),
  full: m.calls_not_joinable_full(),
  guestsFull: m.calls_not_joinable_full(),
};

export type CallJoinRefusal = Exclude<CallJoinOutcome, { readonly _tag: "Granted" }>;

export interface JoinFailureActions {
  readonly retry: () => void;
  readonly openCall: (callId: string, postId: string) => void;
  readonly close: () => void;
}

export const connectFailureKind = (reason: CallDisconnectReason | null) => {
  if (reason === "token") return "token";
  if (reason === "connection_lost") return "connect";

  return null;
};

export const presentNetworkFailure = (retry: () => void) => {
  haptics.error();
  Alert.alert(m.calls_join_failed(), undefined, [
    { style: "cancel", text: m.common_actions_cancel() },
    { text: m.common_actions_retry(), onPress: retry },
  ]);
};

export const presentJoinRefusal = (refusal: CallJoinRefusal, actions: JoinFailureActions) => {
  switch (refusal._tag) {
    case "NotJoinable":
      showToast({ kind: "error", title: NOT_JOINABLE[refusal.reason] });
      return;
    case "AnotherCallLive":
      haptics.warning();
      Alert.alert(m.mobile_calls_another_live_title(), undefined, [
        { style: "cancel", text: m.common_actions_cancel() },
        {
          text: m.mobile_calls_another_live_join(),
          onPress: () => actions.openCall(refusal.callId, refusal.postId),
        },
      ]);
      return;
    case "ReadOnly":
      haptics.error();
      showToast({ kind: "error", title: m.connect_calls_join_read_only() });
      return;
    case "Unavailable":
      haptics.error();
      Alert.alert(m.calls_stage_member_page_missing(), undefined, [
        { text: m.common_actions_go_back(), onPress: actions.close },
      ]);
      return;
    case "NetworkFailed":
      presentNetworkFailure(actions.retry);
      return;
  }
};
