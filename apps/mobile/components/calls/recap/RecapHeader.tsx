import type { LayoutChangeEvent } from "react-native";
import type { RecapStatus } from "@/components/calls/recap/useRecapCall";
import type { CallPerson, RecapPane } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import { CallFaces } from "@/components/calls/CallFaces";
import { formatCallLength, formatCallStart } from "@/components/calls/callFormat";
import { RecapPaneSwitch } from "@/components/calls/recap/RecapPaneSwitch";
import { Icon } from "@/components/native/Icon";

const FACE_SIZE = 22;

const firstName = ({ name }: CallPerson) => name.split(" ")[0] || name;

const peopleLabel = (people: readonly CallPerson[]) => {
  const [first, second] = people.map(firstName);

  if (first === undefined) return "";
  if (second === undefined) return first;
  if (people.length === 2) return m.calls_recap_header_people_two({ first, second });

  return m.calls_recap_header_people_many({ first, second, count: people.length - 2 });
};

export interface RecapHeaderFacts {
  startedAt: number | null;
  durationSeconds: number | null;
  degradedGapMinutes: number | null;
  people: readonly CallPerson[];
}

export interface RecapHeaderProps {
  facts: RecapHeaderFacts;
  title: string;
  status: RecapStatus;
  circle: string;
  panes: readonly RecapPane[];
  pane: RecapPane;
  onPaneChange: (pane: RecapPane) => void;
  onHeadingLayout: (event: LayoutChangeEvent) => void;
}

export const RecapHeader = ({
  facts,
  title,
  status,
  circle,
  panes,
  pane,
  onPaneChange,
  onHeadingLayout,
}: RecapHeaderProps) => {
  const { people, startedAt, durationSeconds, degradedGapMinutes } = facts;
  const gapNoted = degradedGapMinutes !== null && (status === "ready" || status === "summarizing");
  const when = [
    startedAt === null ? "" : m.mobile_calls_recap_started_at({ time: formatCallStart(startedAt) }),
    durationSeconds === null ? "" : formatCallLength(durationSeconds),
  ]
    .filter((part) => part !== "")
    .join(" · ");

  return (
    <View testID="recapHeader" className="mx-4 gap-4 border-border border-b pt-2 pb-5">
      <View onLayout={onHeadingLayout}>
        <Text accessibilityRole="header" className="font-semibold text-2xl tracking-[-0.6px]">
          {title}
        </Text>
      </View>

      <View className="flex-row flex-wrap items-center gap-x-4 gap-y-1.5">
        {when === "" ? null : (
          <Text className="text-[13px] text-muted-foreground leading-6 tabular-nums">{when}</Text>
        )}
        {circle === "" ? null : (
          <Text numberOfLines={1} className="text-[13px] text-muted-foreground leading-6">
            {circle}
          </Text>
        )}
        {people.length > 0 ? (
          <View className="min-w-0 flex-row items-center gap-2">
            <CallFaces people={people} size={FACE_SIZE} />
            <Text numberOfLines={1} className="shrink text-[13px] text-muted-foreground leading-6">
              {peopleLabel(people)}
            </Text>
          </View>
        ) : null}
      </View>

      {panes.length > 1 ? (
        <RecapPaneSwitch panes={panes} selection={pane} onSelect={onPaneChange} />
      ) : null}

      {gapNoted ? (
        <View className="flex-row items-start gap-2">
          <View className="h-5 justify-center">
            <Icon icon={TriangleAlert} size={14} tone="secondary" />
          </View>
          <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-5">
            {m.calls_recap_header_untranscribed_minutes({ count: degradedGapMinutes ?? 0 })}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
