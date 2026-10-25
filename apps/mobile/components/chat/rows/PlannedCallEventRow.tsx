import type { CallDetail } from "@/components/calls/types";
import type { ChatCallEvent } from "@/components/chat/model/chatCallEvent";
import type { ChatSystemRow } from "@/components/chat/model/types";
import type { ChatRowCallbacks, ChatRowFlash } from "./types";
import { m } from "@reintersect/copy/messages";
import { Duration } from "effect";
import { CalendarClock, CalendarX, Ellipsis } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { CallRsvpChoices, CallRsvpSummary } from "@/components/calls/CallRsvp";
import { isInJoinWindow } from "@/components/calls/callCardState";
import {
  DEFAULT_CALL_DURATION_MINUTES,
  formatDurationMinutes,
  formatScheduledFor,
  formatStartsIn,
} from "@/components/calls/callFormat";
import { callMenuItems } from "@/components/calls/callMenu";
import { groupCallRsvps, viewerInvitation } from "@/components/calls/callPeople";
import { useNow } from "@/components/calls/useNow";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { useMyMemberId } from "@/lib/member";
import { ChatCallFrame, ChatCallStatusText } from "./ChatCallFrame";
import { ChatRowButton } from "./ChatRowButton";

const NOW_TICK_MS = Duration.toMillis(Duration.seconds(15));
const IDLE_TICK_MS = Duration.toMillis(Duration.hours(1));
const LINE_HOLDER = " ";

interface PlannedStatusOptions {
  readonly call: CallDetail | undefined;
  readonly cancelled: boolean;
  readonly scheduledFor: number | null;
  readonly nowMs: number;
}

const plannedStatusText = ({ call, cancelled, scheduledFor, nowMs }: PlannedStatusOptions) => {
  if (cancelled && call === undefined) return LINE_HOLDER;
  if (cancelled) {
    return call?.endReason === "neverJoined"
      ? m.circle_chat_stream_call_nobody_joined()
      : m.circle_chat_stream_call_cancelled();
  }
  if (scheduledFor === null) return LINE_HOLDER;
  if (isInJoinWindow(scheduledFor, nowMs)) return formatStartsIn(scheduledFor, nowMs);

  const length = formatDurationMinutes(call?.durationMinutes ?? DEFAULT_CALL_DURATION_MINUTES);

  return `${formatScheduledFor(scheduledFor, nowMs)} · ${length}`;
};

interface PlannedCallPartProps {
  row: ChatSystemRow;
  event: ChatCallEvent;
  call: CallDetail | undefined;
  callbacks: ChatRowCallbacks;
}

interface PlannedCallActionsProps extends PlannedCallPartProps {
  scheduledFor: number | null;
  joinable: boolean;
}

const PlannedCallActions = ({
  event,
  call,
  callbacks,
  scheduledFor,
  joinable,
}: PlannedCallActionsProps) => {
  const { onJoinDmCall, onRenameCall, onMoveCall, onCancelCall } = callbacks;
  const menu = callMenuItems({
    onRename: onRenameCall && (() => onRenameCall(event)),
    onMove: scheduledFor === null || onMoveCall === undefined ? undefined : () => onMoveCall(event),
    onCancel: onCancelCall && (() => onCancelCall(event)),
  });

  return (
    <View className="shrink-0 flex-row items-center gap-1.5">
      {joinable && onJoinDmCall ? (
        <ChatRowButton
          label={m.circle_chat_stream_call_join()}
          onPress={() => onJoinDmCall(event)}
          testID="chatPlannedCallJoin"
        />
      ) : null}
      {menu.length > 0 ? (
        <NativeDropdown items={menu} label={call?.title ?? undefined}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.calls_recap_card_actions_label({ noun: "call" })}
            className="size-7 items-center justify-center rounded-md active:bg-muted"
            testID="chatPlannedCallMenu"
          >
            <Icon icon={Ellipsis} size={16} tone="secondary" />
          </Pressable>
        </NativeDropdown>
      ) : null}
    </View>
  );
};

const PlannedCallAnswers = ({ row, event, call, callbacks }: PlannedCallPartProps) => {
  const myMemberId = useMyMemberId();
  const invitation = call === undefined ? undefined : viewerInvitation(call, myMemberId);

  return (
    <View className="min-h-5 min-w-0 flex-row items-center">
      {row.author.isViewer ? (
        <CallRsvpSummary groups={call === undefined ? [] : groupCallRsvps(call)} />
      ) : (
        <CallRsvpChoices
          value={invitation?.rsvp ?? null}
          onChange={(response) => {
            if (invitation !== undefined) callbacks.onAnswerRsvp?.(event, response);
          }}
        />
      )}
    </View>
  );
};

export interface PlannedCallEventRowProps extends PlannedCallPartProps {
  cancelled: boolean;
  flash: ChatRowFlash | null;
}

export const PlannedCallEventRow = ({
  row,
  event,
  cancelled,
  call,
  flash,
  callbacks,
}: PlannedCallEventRowProps) => {
  const scheduledFor = cancelled ? null : (call?.scheduledFor ?? null);
  const nowMs = useNow(scheduledFor === null ? IDLE_TICK_MS : NOW_TICK_MS, event.callId);
  const parts = { row, event, call, callbacks };

  return (
    <ChatCallFrame
      testID={`chatPlannedCall-${event.callId}`}
      author={row.author.name}
      at={row.createdAt}
      title={call?.title ?? m.circle_chat_stream_call_untitled({ noun: "call" })}
      flash={flash}
      icon={cancelled ? CalendarX : CalendarClock}
      status={
        <ChatCallStatusText>
          {plannedStatusText({ call, cancelled, scheduledFor, nowMs })}
        </ChatCallStatusText>
      }
      action={
        cancelled ? null : (
          <PlannedCallActions
            {...parts}
            scheduledFor={scheduledFor}
            joinable={scheduledFor !== null && isInJoinWindow(scheduledFor, nowMs)}
          />
        )
      }
    >
      {cancelled ? null : <PlannedCallAnswers {...parts} />}
    </ChatCallFrame>
  );
};
