import type { ConnectCallMirrorPerson } from "@reintersect/database/browser";
import type { CallMirror } from "@/components/calls/callMirror";
import type { VisibleCallCardState } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Pressable, View } from "react-native";
import {
  CallJoinButton,
  CallSummarySection,
  EndedAt,
  isEndedState,
  useWideCard,
} from "@/components/calls/CallCardParts";
import { CallCardRow, isLiveState, isUpcomingState } from "@/components/calls/CallCardRow";
import { CallRsvpSummary } from "@/components/calls/CallRsvp";
import {
  joinedMirrorPeople,
  mirrorFacts,
  mirrorPeople,
  mirrorRsvpGroups,
  presentMirrorPeople,
  toMirrorCallPerson,
} from "@/components/calls/callMirror";
import { ExternalAuthorChip } from "@/components/connect/ExternalAuthorChip";

export interface ConnectedCallCardProps {
  mirror: CallMirror;
  title: string;
  state: VisibleCallCardState;
  nowMs: number;
  detached: boolean;
  joinPending: boolean;
  onJoin?: () => void;
  onOpenSummary?: () => void;
}

interface MirrorFooterProps {
  mirror: CallMirror;
  state: VisibleCallCardState;
  people: readonly ConnectCallMirrorPerson[];
}

const MirrorFooter = ({ mirror, state, people }: MirrorFooterProps) => {
  if (state === "ended_summary") {
    return (
      <CallSummarySection
        summary={mirror.summary}
        joined={joinedMirrorPeople(people).map(toMirrorCallPerson)}
        degradedGapMinutes={mirror.degraded ? mirror.degradedGapMinutes : null}
      />
    );
  }

  const rsvpGroups = isUpcomingState(state) ? mirrorRsvpGroups(people) : [];

  if (rsvpGroups.length === 0) return null;

  return (
    <View className="mt-2 min-w-0 flex-row flex-wrap items-center gap-x-3 gap-y-2 border-border/70 border-t pt-2">
      <CallRsvpSummary groups={rsvpGroups} />
    </View>
  );
};

const openAction = ({
  state,
  detached,
  onJoin,
  onOpenSummary,
}: Pick<ConnectedCallCardProps, "state" | "detached" | "onJoin" | "onOpenSummary">) => {
  if (state === "ended_summary") return onOpenSummary;
  if (detached || !(isUpcomingState(state) || isLiveState(state))) return undefined;

  return onJoin;
};

export const ConnectedCallCard = (props: ConnectedCallCardProps) => {
  const { mirror, title, state, nowMs, detached, joinPending, onJoin } = props;
  const { wide, onLayout } = useWideCard();
  const people = mirrorPeople(mirror);
  const onOpen = openAction(props);
  const joinable = !detached && (isLiveState(state) || state === "scheduled_joinable");
  const ended = isEndedState(state) ? mirror.endedAt : null;
  const label = isUpcomingState(state)
    ? m.connect_calls_card_scheduled_label({ workspace: mirror.originWorkspaceName })
    : m.connect_calls_card_label({ workspace: mirror.originWorkspaceName });

  return (
    <Pressable
      testID="connectedCallCard"
      accessibilityRole={onOpen ? "button" : undefined}
      accessibilityHint={label}
      disabled={!onOpen}
      onPress={onOpen}
      onLayout={onLayout}
      className="rounded-lg border border-border bg-card px-2.5 py-2 active:opacity-80"
    >
      <CallCardRow
        call={mirror}
        title={title}
        state={state}
        nowMs={nowMs}
        facts={mirrorFacts(mirror)}
        present={presentMirrorPeople(people).map(toMirrorCallPerson)}
        recapDeleted={
          state === "ended_recap_deleted" ? m.calls_recap_card_recap_deleted() : undefined
        }
        notice={detached ? m.connect_calls_card_detached() : undefined}
        qualifier={
          <View className="max-w-[45%] shrink-0">
            <ExternalAuthorChip workspaceName={mirror.originWorkspaceName} peerKind="reintersect" />
          </View>
        }
        wide={wide}
        footnote={!wide && ended !== null ? <EndedAt endedAt={ended} /> : undefined}
        trailing={
          <>
            {wide && ended !== null ? <EndedAt endedAt={ended} /> : null}
            {joinable && onJoin ? <CallJoinButton pending={joinPending} onJoin={onJoin} /> : null}
          </>
        }
      />
      <MirrorFooter mirror={mirror} state={state} people={people} />
    </Pressable>
  );
};
