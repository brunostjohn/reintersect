import type { ChatCallEvent, ChatCallEventState } from "@/components/chat/model/chatCallEvent";
import type { ChatSystemRow } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash, ChatRowLookups } from "./types";
import { m } from "@reintersect/copy/messages";
import { Phone, PhoneMissed } from "lucide-react-native";
import { callEventState, callMinutes } from "@/components/chat/model/chatCallEvent";
import { ChatCallFrame, ChatCallStatusText } from "./ChatCallFrame";
import { ChatRowButton } from "./ChatRowButton";
import {
  callBackLabel,
  callEventStatusText,
  callEventTitle,
  callEventUnanswered,
} from "./callRowLabels";
import { PlannedCallEventRow } from "./PlannedCallEventRow";

interface CallEventActionProps {
  event: ChatCallEvent;
  state: ChatCallEventState;
  caller: boolean;
  callbacks: ChatRowCallbacks;
  lookups: ChatRowLookups | undefined;
}

const CallEventAction = ({ event, state, caller, callbacks, lookups }: CallEventActionProps) => {
  const { onJoinDmCall, onOpenDmRecap, onCallBack } = callbacks;

  if ((state === "ringing" || state === "live") && onJoinDmCall) {
    return (
      <ChatRowButton
        label={m.circle_chat_stream_call_join()}
        onPress={() => onJoinDmCall(event)}
        testID="chatCallEventJoin"
      />
    );
  }
  if (state === "recap" && onOpenDmRecap) {
    return (
      <ChatRowButton
        label={m.circle_chat_stream_call_summary()}
        onPress={() => onOpenDmRecap(event)}
        testID="chatCallEventSummary"
      />
    );
  }
  if (state === "missed" && onCallBack) {
    return (
      <ChatRowButton
        label={callBackLabel(caller)}
        disabled={lookups?.startingCall === true}
        onPress={() => onCallBack(event)}
        testID="chatCallEventCallBack"
      />
    );
  }

  return null;
};

export interface ChatCallEventRowProps {
  row: ChatSystemRow;
  event: ChatCallEvent;
  flash: ChatRowFlash | null;
  callbacks: ChatRowCallbacks;
  lookups: ChatRowLookups | undefined;
}

export const ChatCallEventRow = ({
  row,
  event,
  flash,
  callbacks,
  lookups,
}: ChatCallEventRowProps) => {
  const caller = row.author.isViewer;
  const state = callEventState(event, { caller });

  if (state === "scheduled" || state === "cancelled") {
    return (
      <PlannedCallEventRow
        row={row}
        event={event}
        cancelled={state === "cancelled"}
        call={lookups?.plannedCall?.(event.callId)}
        flash={flash}
        callbacks={callbacks}
      />
    );
  }

  const unanswered = callEventUnanswered(state);

  return (
    <ChatCallFrame
      testID={`chatCallEvent-${event.callId}`}
      author={row.author.name}
      at={row.createdAt}
      title={callEventTitle({ state, caller })}
      flash={flash}
      live={state === "live"}
      headline={state === "recap" ? (event.call?.headline ?? null) : null}
      icon={unanswered ? PhoneMissed : Phone}
      status={
        unanswered ? undefined : (
          <ChatCallStatusText>
            {callEventStatusText({ state, minutes: callMinutes(event.call) })}
          </ChatCallStatusText>
        )
      }
      action={
        <CallEventAction
          event={event}
          state={state}
          caller={caller}
          callbacks={callbacks}
          lookups={lookups}
        />
      }
    />
  );
};
