import type {
  CallMenuActions,
  CallRecord,
  CallRsvpResponse,
  VisibleCallCardState,
} from "@/components/calls/types";
import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Ellipsis, Link } from "lucide-react-native";
import { Pressable, View } from "react-native";
import {
  CallJoinButton,
  CallSummarySection,
  CONTROL_HIT_SLOP,
  EndedAt,
  isEndedState,
  useWideCard,
} from "@/components/calls/CallCardParts";
import { CallCardRow, isLiveState, isUpcomingState } from "@/components/calls/CallCardRow";
import { CallRsvpChoices, CallRsvpSummary } from "@/components/calls/CallRsvp";
import { joinedParticipants } from "@/components/calls/callCardState";
import { callMenuItems } from "@/components/calls/callMenu";
import {
  callFacts,
  groupCallRsvps,
  recapDeletedLabel,
  toCallPeople,
  viewerInvitation,
} from "@/components/calls/callPeople";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";

const claimMenuTouch = () => undefined;

export interface CallCardProps {
  call: CallRecord;
  title: string;
  state: VisibleCallCardState;
  nowMs: number;
  memberId: string;
  joinPending: boolean;
  menu: CallMenuActions;
  onOpen?: () => void;
  onJoin?: () => void;
  onRetry?: () => void;
  onRsvp?: (response: CallRsvpResponse) => void;
}

interface CallTrailingProps
  extends Pick<CallCardProps, "call" | "state" | "joinPending" | "onJoin" | "onRetry"> {
  items: NativeDropdownItem[];
  title: string;
  wide: boolean;
  onCopyLink?: () => void;
}

const CallTrailing = ({
  call,
  state,
  joinPending,
  onJoin,
  onRetry,
  onCopyLink,
  items,
  title,
  wide,
}: CallTrailingProps) => (
  <>
    {wide && isEndedState(state) && call.endedAt !== null ? (
      <EndedAt endedAt={call.endedAt} />
    ) : null}
    <View className="shrink-0 flex-row items-center gap-1">
      {onJoin && (isLiveState(state) || state === "scheduled_joinable") ? (
        <CallJoinButton pending={joinPending} onJoin={guardMenuPress(onJoin)} />
      ) : null}
      {state === "scheduled" && onCopyLink ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={m.common_actions_copy_link()}
          onPress={guardMenuPress(onCopyLink)}
          hitSlop={CONTROL_HIT_SLOP}
          className="h-7 flex-row items-center gap-1.5 rounded-md px-2 active:bg-muted"
        >
          <Icon icon={Link} size={14} tone="secondary" />
          {wide ? (
            <Text className="text-[13px] text-muted-foreground">
              {m.common_actions_copy_link()}
            </Text>
          ) : null}
        </Pressable>
      ) : null}
      {state === "ended_failed" && onRetry ? (
        <Pressable
          accessibilityRole="button"
          onPress={guardMenuPress(onRetry)}
          hitSlop={CONTROL_HIT_SLOP}
          className="h-7 justify-center rounded-md px-2 active:bg-muted"
        >
          <Text className="text-[13px]">{m.common_actions_try_again()}</Text>
        </Pressable>
      ) : null}
      {items.length > 0 ? (
        <NativeDropdown items={items} label={title}>
          <Pressable
            testID="callCardMenu"
            accessibilityRole="button"
            accessibilityLabel={m.calls_recap_card_actions_label({ noun: "meeting" })}
            onPress={claimMenuTouch}
            className="-my-1.5 -mr-1.5 size-9 items-center justify-center rounded-md"
          >
            <Icon icon={Ellipsis} size={16} tone="secondary" />
          </Pressable>
        </NativeDropdown>
      ) : null}
    </View>
  </>
);

export const CallCard = (props: CallCardProps) => {
  const { call, title, state, memberId, menu, onOpen, onRsvp } = props;
  const { wide, onLayout } = useWideCard();
  const upcoming = isUpcomingState(state);
  const items = callMenuItems(menu, "meeting");
  const rsvpGroups = upcoming ? groupCallRsvps(call) : [];
  const invitation = upcoming ? viewerInvitation(call, memberId) : undefined;
  const recapDeleted =
    state === "ended_recap_deleted"
      ? recapDeletedLabel({ call, viewerMemberId: memberId })
      : undefined;

  return (
    <NativeContextMenu items={items} title={title}>
      <Pressable
        testID="callCard"
        accessibilityRole={onOpen ? "button" : undefined}
        accessibilityHint={
          upcoming ? m.calls_recap_card_scheduled_label() : m.calls_recap_card_label()
        }
        disabled={!onOpen}
        onPress={onOpen}
        onLayout={onLayout}
        className="rounded-lg border border-border bg-card px-2.5 py-2 active:opacity-80"
      >
        <CallCardRow
          call={call}
          title={title}
          state={state}
          nowMs={props.nowMs}
          facts={callFacts(call)}
          present={toCallPeople(
            call.participants.filter(({ present }) => present),
            call.participants,
          )}
          recapDeleted={recapDeleted}
          wide={wide}
          footnote={
            !wide && isEndedState(state) && call.endedAt !== null ? (
              <EndedAt endedAt={call.endedAt} />
            ) : undefined
          }
          trailing={
            <CallTrailing
              {...props}
              items={items}
              title={title}
              wide={wide}
              onCopyLink={menu.onCopyLink}
            />
          }
        />
        {state === "ended_summary" ? (
          <CallSummarySection
            summary={call.summary}
            joined={toCallPeople(joinedParticipants(call.participants), call.participants)}
            degradedGapMinutes={call.degraded ? call.degradedGapMinutes : null}
            onTranscript={menu.onViewTranscript}
          />
        ) : null}
        {rsvpGroups.length > 0 || invitation ? (
          <View className="mt-2 min-w-0 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2 border-border/70 border-t pt-2">
            <CallRsvpSummary groups={rsvpGroups} />
            {invitation && onRsvp ? (
              <CallRsvpChoices value={invitation.rsvp} onChange={onRsvp} />
            ) : null}
          </View>
        ) : null}
      </Pressable>
    </NativeContextMenu>
  );
};
