import type { CallCardState, CallDetail } from "@/components/calls/types";
import type { ActivityEntry } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { decodeCallSummary, summaryCountsLabel } from "@/components/calls/callSummary";
import { useMyMemberId } from "@/lib/member";
import { ActivityCallPeople } from "./ActivityCallPeople";
import { ActivitySourceSection } from "./ActivitySourceSection";
import { ActivitySourceWindow } from "./ActivitySourceWindow";
import { activityCallPeople } from "./activityCallRoster";
import { callSourceOrigin } from "./activityDetailQueries";

const OVERVIEW_LINES = 3;

export interface ActivityCallSourcesProps {
  readonly entry: ActivityEntry;
  readonly call: CallDetail;
  readonly card: CallCardState;
}

export const ActivityCallSources = ({ entry, call, card }: ActivityCallSourcesProps) => {
  const viewerId = useMyMemberId();
  const people = activityCallPeople(call);
  const note = call.note?.trim() || null;
  const summary = card === "ended_summary" ? decodeCallSummary(call.summary) : null;
  const counts = summary === null ? "" : summaryCountsLabel(summary);

  return (
    <>
      <ActivitySourceWindow
        origin={callSourceOrigin({ entry, call, viewerId })}
        teamSlug={entry.circle?.slug ?? null}
        label={m.activity_source_planned()}
      />
      {note === null ? null : (
        <ActivitySourceSection label={m.activity_call_agenda()} note={null}>
          <Text testID="activityCallAgenda" className="text-[15px] text-foreground leading-6">
            {note}
          </Text>
        </ActivitySourceSection>
      )}
      {people.length === 0 ? null : (
        <ActivityCallPeople
          label={
            call.status === "ended"
              ? m.activity_call_people_joined()
              : m.activity_call_people_invited()
          }
          people={people}
        />
      )}
      {summary === null ? null : (
        <ActivitySourceSection label={m.activity_call_recap()} note={null}>
          <View testID="activityCallSummary" className="gap-1">
            <Text className="font-semibold text-[15px] text-foreground">{summary.headline}</Text>
            <Text
              numberOfLines={OVERVIEW_LINES}
              className="text-[15px] text-foreground/90 leading-6"
            >
              {summary.overview.text}
            </Text>
            {counts === "" ? null : (
              <Text className="text-muted-foreground text-xs tabular-nums">{counts}</Text>
            )}
          </View>
        </ActivitySourceSection>
      )}
    </>
  );
};
